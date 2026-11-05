<script setup lang="ts">
/**
 * Documento equivalente electrónico POS (SIMULADO), a 80 mm de ancho. Campos de los arts. 19-20 de la
 * Res. DIAN 165/2023. Colores fijos (papel térmico: negro sobre blanco), sin tokens: no cambia con el tema.
 */
import type { FiscalDocument as PosDocumentView } from '~~/shared/types/api'
import { METHOD_LABEL } from '~/composables/caja/payment'
import type { PaymentMethod } from '~~/shared/types'

const props = defineProps<{ doc: PosDocumentView }>()
const d = computed(() => props.doc.document)
const qr = computed(() => qrSvg(d.value.qrUrl, 1))
const pct = (bps: number) => `${bps / 100} %`.replace('.', ',')
const method = (m: string) => METHOD_LABEL[m as PaymentMethod] ?? m
</script>

<template>
  <article class="pos-receipt" aria-label="Documento equivalente POS simulado">
    <header class="pos-center">
      <p class="pos-name">{{ d.seller.name }}</p>
      <p>NIT {{ d.seller.nit }}</p>
      <p>Responsable del INC</p>
    </header>

    <p class="pos-sim"><strong>DOCUMENTO SIMULADO</strong><br />No transmitido ni validado por la DIAN. Sin validez fiscal.</p>

    <p class="pos-center pos-denom">{{ d.denomination }}</p>
    <dl class="pos-kv">
      <div><dt>Documento</dt><dd class="pos-strong">{{ d.number }}</dd></div>
      <div><dt>Consecutivo</dt><dd>{{ d.consecutive }}</dd></div>
      <div><dt>Fecha</dt><dd>{{ d.issuedAt.date }} {{ d.issuedAt.time }}</dd></div>
      <div v-if="d.order.tableLabel"><dt>Mesa</dt><dd>{{ d.order.tableLabel }} · Orden {{ d.order.number }}</dd></div>
      <div v-else-if="d.order.channel === 'barra'"><dt>Barra</dt><dd>{{ d.order.tabName }} · Orden {{ d.order.number }}</dd></div>
      <div v-else><dt>Para llevar</dt><dd>Orden {{ d.order.number }}</dd></div>
    </dl>
    <p class="pos-small">Autorización {{ d.authorization.resolution }}. Prefijo {{ d.authorization.prefix }} del {{ d.authorization.rangeFrom }} al {{ d.authorization.rangeTo }}. Vigente {{ d.authorization.validFrom }} a {{ d.authorization.validTo }}.</p>

    <p class="pos-small">Adquirente: {{ d.buyer.name }} · {{ d.buyer.id }}</p>

    <table class="pos-lines">
      <thead><tr><th>Cant. Descripción</th><th class="pos-r">Total</th></tr></thead>
      <tbody>
        <tr v-for="(l, i) in d.lines" :key="i">
          <td>
            <span class="pos-strong">{{ l.qty }}</span> {{ l.description }}
            <span v-if="l.courtesy" class="pos-small pos-block">Cód. {{ l.code }} · CORTESÍA · {{ l.courtesy.reason }} · precio de carta {{ formatMoney(l.courtesy.listValue) }} · sin INC</span>
            <span v-else class="pos-small pos-block">Cód. {{ l.code }} · {{ formatMoney(l.unitPrice) }} c/u · {{ l.tax.label }} {{ formatMoney(l.tax.amount) }}</span>
          </td>
          <td class="pos-r">{{ formatNumber(l.total) }}</td>
        </tr>
      </tbody>
    </table>

    <dl class="pos-kv pos-totals">
      <div><dt>Subtotal (base)</dt><dd>{{ formatMoney(d.subtotal) }}</dd></div>
      <div v-for="t in d.taxes" :key="t.code"><dt>{{ t.label }} sobre {{ formatMoney(t.base) }}</dt><dd>{{ formatMoney(t.amount) }}</dd></div>
      <div class="pos-total"><dt>TOTAL</dt><dd>{{ formatMoney(d.total) }}</dd></div>
      <div v-if="d.courtesies"><dt>Cortesías ({{ d.courtesies.count }}), no cobradas</dt><dd>{{ formatMoney(d.courtesies.listValue) }}</dd></div>
      <template v-if="d.tip && d.tip.amount > 0">
        <div><dt>Propina voluntaria</dt><dd>{{ formatMoney(d.tip.amount) }}</dd></div>
        <div class="pos-strong"><dt>Total con propina</dt><dd>{{ formatMoney(d.totalWithTip) }}</dd></div>
        <p class="pos-small">{{ d.tip.note }}</p>
      </template>
    </dl>

    <p class="pos-h">Medios de pago</p>
    <dl class="pos-kv">
      <div v-for="(p, i) in d.payments" :key="i">
        <dt>{{ method(p.method) }}<span v-if="p.reference" class="pos-small pos-block">Ref. {{ p.reference }}</span></dt>
        <dd>{{ formatMoney(p.amount + p.tipAmount) }}</dd>
      </div>
    </dl>

    <div class="pos-center pos-qr">
      <div class="pos-qr-img" aria-label="Código QR del documento (simulado)" v-html="qr" />
      <p class="pos-small"><strong>CUDE (SIMULADO)</strong></p>
      <p class="pos-cude">{{ d.cude.value }}</p>
      <p class="pos-small">{{ d.cude.algorithm }} · Ambiente {{ d.environment }}</p>
    </div>

    <p class="pos-small pos-center">{{ d.software.name }} · {{ d.software.maker }} · NIT {{ d.software.makerNit }}</p>
    <p class="pos-center pos-thanks">Gracias por tu visita</p>
  </article>
</template>

<style>
/* Papel térmico de 80 mm (≈ 302 px): tipografía mono, negro sobre blanco */
.pos-receipt {
  width: 80mm;
  max-width: 100%;
  box-sizing: border-box;
  padding: 4mm 4mm 6mm;
  background: #fff;
  color: #000;
  font-family: 'Atkinson Hyperlegible Mono', ui-monospace, monospace;
  font-size: 11px;
  line-height: 1.35;
  font-variant-numeric: tabular-nums;
}
.pos-receipt p { margin: 0 0 1.5mm; }
.pos-center { text-align: center; }
.pos-name { font-family: var(--font-display); font-weight: var(--tenant-display-weight, 800); font-size: 20px; letter-spacing: 0.02em; line-height: 1.15; margin-bottom: 1mm !important; }
.pos-strong { font-weight: 800; }
.pos-small { font-size: 9.5px; }
.pos-block { display: block; }
.pos-r { text-align: right; white-space: nowrap; padding-left: 2mm; }
.pos-denom { font-size: 9.5px; margin: 2mm 0 !important; }
.pos-sim { border: 1.5px solid #000; padding: 1.5mm; text-align: center; font-size: 10px; margin: 2mm 0 !important; }
.pos-h { font-weight: 800; border-top: 1px dashed #000; padding-top: 2mm; margin-top: 2mm !important; }
.pos-kv { margin: 0; }
.pos-kv > div { display: flex; justify-content: space-between; gap: 3mm; }
.pos-kv dt { min-width: 0; }
.pos-kv dd { margin: 0; text-align: right; white-space: nowrap; }
.pos-totals { border-top: 1px dashed #000; margin-top: 2mm; padding-top: 2mm; }
.pos-total { font-size: 15px; font-weight: 800; margin: 1mm 0; }
.pos-lines { width: 100%; border-collapse: collapse; margin-top: 2mm; }
.pos-lines th { text-align: left; border-bottom: 1px solid #000; font-size: 9.5px; padding-bottom: 1mm; }
.pos-lines th.pos-r { text-align: right; }
.pos-lines td { vertical-align: top; padding: 1mm 0; border-bottom: 1px dotted #888; }
.pos-qr { border-top: 1px dashed #000; margin-top: 3mm; padding-top: 3mm; }
.pos-qr-img { width: 34mm; height: 34mm; margin: 0 auto 2mm; }
.pos-qr-img svg { width: 100%; height: 100%; display: block; shape-rendering: crispEdges; }
.pos-cude { font-size: 8.5px; word-break: break-all; line-height: 1.25; }
.pos-thanks { margin-top: 3mm !important; font-weight: 800; }
</style>
