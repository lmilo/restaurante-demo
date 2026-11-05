#!/usr/bin/env bash
# Smoke test del flujo completo contra un servidor en marcha (pnpm dev).
# Uso: BASE=http://localhost:3210 bash scripts/smoke.sh
# Requiere curl y jq. Reinicia la demo al empezar (NUXT_DEMO_MODE=true, o DEMO_MODE=true en `nuxt dev`).
# Las cookies de sesión quedan en $SMOKE_DIR y nunca se imprimen.
set -euo pipefail

BASE="${BASE:-http://localhost:3210}"
SMOKE_DIR="${SMOKE_DIR:-$(mktemp -d -t restaurante-smoke-XXXX)}"
mkdir -p "$SMOKE_DIR"

ok() { printf '  \033[32mOK\033[0m %s\n' "$*"; }
fail() { printf '  \033[31mFALLA\033[0m %s\n' "$*" >&2; exit 1; }
step() { printf '\n> %s\n' "$*"; }

# req <rol> <método> <ruta> [body] [cabecera extra]
req() {
  local role="$1" method="$2" path="$3" body="${4:-}" extra="${5:-}"
  local args=(-s -S -X "$method" -b "$SMOKE_DIR/$role.jar" -c "$SMOKE_DIR/$role.jar" -H 'content-type: application/json')
  [[ -n "$extra" ]] && args+=(-H "$extra")
  [[ -n "$body" ]] && args+=(-d "$body")
  local out code
  out=$(curl "${args[@]}" -w '\n%{http_code}' "$BASE$path")
  code="${out##*$'\n'}"
  out="${out%$'\n'*}"
  if [[ "$code" -ge 400 ]]; then
    { echo "$out" | jq -c '{statusCode, message, data}' 2>/dev/null || echo "$out"; } >&2
    fail "$method $path -> HTTP $code"
  fi
  echo "$out"
}

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
# Cada rol es un aparato distinto (un tarro de cookies = un navegador = una sesión viva).
# El primero se autoriza con un código directo en BD (pnpm device:code, primer arranque);
# los demás, con códigos que emite el admin por la API. Los códigos no se imprimen.
enroll_cli() {
  local code
  code=$(cd "$ROOT" && pnpm -s device:code --json --name "smoke $1" | jq -r .code)
  req "$1" POST /api/auth/device "{\"code\":\"$code\"}" > /dev/null && ok "dispositivo $1 autorizado (código por terminal)"
}
enroll() {
  local code
  code=$(req admin POST /api/admin/devices/enroll-codes "{\"name\":\"smoke $1\"}" | jq -r .code)
  req "$1" POST /api/auth/device "{\"code\":\"$code\"}" > /dev/null && ok "dispositivo $1 autorizado (código del admin)"
}

step "Dispositivos autorizados"
NOAUTH=$(curl -s -w '\n%{http_code}' "$BASE/api/auth/staff")
[[ "${NOAUTH##*$'\n'}" == 403 && $(echo "${NOAUTH%$'\n'*}" | jq -r '.data.code') == device_not_enrolled ]] && ok "sin dispositivo: /api/auth/staff -> 403 device_not_enrolled" || fail "lista del personal sin dispositivo"
echo "${NOAUTH%$'\n'*}" | jq -e 'has("users") | not' > /dev/null && ok "sin dispositivo no se revela la lista" || fail "la lista se filtra sin dispositivo"
enroll_cli admin

# El login exige userId (el teclado elige a la persona): se toma de la lista del personal, ya desde un aparato autorizado
STAFF=$(req admin GET /api/auth/staff)
uid() { echo "$STAFF" | jq -r --arg n "$1" '.users[] | select(.name==$n) | .id'; }
declare -A WHO=([admin]='Andrea (admin)' [cajero]='Julián (caja)' [mesera]='Camila' [cocina]='Ramiro (barra)')
login() { req "$1" POST /api/auth/login "{\"pin\":\"$2\",\"userId\":\"$(uid "${WHO[$1]}")\"}" > /dev/null && ok "login $1"; }
C=$(curl -s -o /dev/null -w '%{http_code}' -H 'content-type: application/json' -d "{\"pin\":\"1111\",\"userId\":\"$(uid "${WHO[admin]}")\"}" "$BASE/api/auth/login")
[[ "$C" == 403 ]] && ok "login sin dispositivo -> 403" || fail "login sin dispositivo -> $C"

step "Reinicio de la demo"
login admin 1111
RESET=$(req admin POST /api/demo/reset)
echo "$RESET" | jq -r '"  semilla: \(.orders) órdenes históricas en \(.ms) ms"'
[[ $(echo "$RESET" | jq -r '.frames.mesera.token // empty') != "" ]] && ok "el reinicio devuelve tokens de marco nuevos" || fail "reinicio sin frames"

step "Seguridad: login, cabeceras y health"
C=$(curl -s -o /dev/null -w '%{http_code}' -H 'content-type: application/json' -d '{"pin":"1111"}' "$BASE/api/auth/login")
[[ "$C" == 400 ]] && ok "login sin userId -> 400" || fail "login sin userId -> $C"
C=$(curl -s -o /dev/null -w '%{http_code}' -b "$SMOKE_DIR/admin.jar" -H 'content-type: application/json' -H 'x-forwarded-for: 9.9.9.9' \
  -d "{\"pin\":\"0000\",\"userId\":\"$(uid 'Sofía')\"}" "$BASE/api/auth/login")
[[ "$C" == 401 ]] && ok "PIN errado -> 401 (X-Forwarded-For no cambia la llave del freno)" || fail "PIN errado -> $C"
HDRS=$(curl -s -D - -o /dev/null "$BASE/login")
grep -qi '^x-frame-options: SAMEORIGIN' <<< "$HDRS" && grep -qi '^x-content-type-options: nosniff' <<< "$HDRS" && ok "cabeceras anti-clickjacking y nosniff" || fail "faltan cabeceras de seguridad"
[[ $(curl -s "$BASE/api/health" | jq 'has("demoMode")') == false ]] && ok "health no publica el modo demo" || fail "health publica demoMode"

[[ $(req admin GET /api/admin/devices | jq '[.[] | select(.current)] | length') == 1 ]] && ok "el reinicio conserva los dispositivos autorizados" || fail "el reinicio borró los dispositivos"

step "Login por PIN"
for r in mesera cocina cajero sofia otro; do enroll "$r"; done
login mesera 3333
login cocina 5555
login cajero 2222
login admin 1111

step "Revocación de sesión"
WHO[sofia]='Sofía'
login sofia 4444
[[ $(req sofia GET /api/auth/me | jq -r '.user.role') == mesero ]] && ok "sofía con sesión"
req admin PATCH "/api/admin/users/$(uid 'Sofía')" '{"pin":"4444"}' > /dev/null
REVOKED=$(curl -s -D "$SMOKE_DIR/revoked.hdr" -b "$SMOKE_DIR/sofia.jar" -c "$SMOKE_DIR/sofia.jar" "$BASE/api/auth/me")
[[ $(echo "$REVOKED" | jq -r '.data.code') == session_revoked ]] && ok "cambiar el PIN revoca la sesión vigente (401 session_revoked)" || fail "sesión no revocada"
grep -qi '^set-cookie: nuxt-session=' "$SMOKE_DIR/revoked.hdr" && ok "la respuesta borra la cookie revocada" || fail "la cookie revocada no se borra"

step "Logout de verdad y revocación de dispositivo"
login sofia 4444
cp "$SMOKE_DIR/sofia.jar" "$SMOKE_DIR/sofia-copia.jar"
req sofia POST /api/auth/logout > /dev/null
[[ $(curl -s -b "$SMOKE_DIR/sofia-copia.jar" "$BASE/api/auth/me" | jq -r '.data.code') == session_revoked ]] && ok "tras el logout, una copia de la cookie ya no sirve" || fail "la copia de la cookie sobrevivió al logout"
login sofia 4444
SOFIA_DEV=$(req admin GET /api/admin/devices | jq -r '[.[] | select(.name=="smoke sofia" and .revokedAt==null)] | max_by(.createdAt) | .id')
[[ $(curl -s -o /dev/null -w '%{http_code}' -b "$SMOKE_DIR/admin.jar" -X POST "$BASE/api/admin/devices/$(req admin GET /api/admin/devices | jq -r '.[] | select(.current) | .id')/revoke") == 409 ]] && ok "el admin no puede revocar su propio dispositivo" || fail "se revocó el dispositivo propio"
req admin POST "/api/admin/devices/$SOFIA_DEV/revoke" > /dev/null
REVOKED=$(curl -s -D "$SMOKE_DIR/dev-revoked.hdr" -b "$SMOKE_DIR/sofia.jar" -c "$SMOKE_DIR/sofia.jar" "$BASE/api/auth/me")
[[ $(echo "$REVOKED" | jq -r '.data.code') == device_revoked ]] && ok "revocar el dispositivo tumba su sesión (401 device_revoked)" || fail "sesión viva en dispositivo revocado"
grep -qi '^set-cookie: nuxt-session=' "$SMOKE_DIR/dev-revoked.hdr" && ok "y borra la cookie de sesión" || fail "la cookie no se borra al revocar"
[[ $(curl -s -o /dev/null -w '%{http_code}' -b "$SMOKE_DIR/sofia.jar" "$BASE/api/auth/staff") == 403 ]] && ok "el dispositivo revocado ya no ve la lista" || fail "dispositivo revocado ve la lista"

step "Freno por persona y dispositivo"
for i in 1 2 3 4 5; do curl -s -o /dev/null -b "$SMOKE_DIR/otro.jar" -H 'content-type: application/json' -d "{\"pin\":\"0000\",\"userId\":\"$(uid 'Camila')\"}" "$BASE/api/auth/login"; done
LOCK=$(curl -s -b "$SMOKE_DIR/otro.jar" -H 'content-type: application/json' -d "{\"pin\":\"3333\",\"userId\":\"$(uid 'Camila')\"}" "$BASE/api/auth/login")
[[ $(echo "$LOCK" | jq -r '.data.code + ":" + .data.scope') == too_many_attempts:user_device ]] && ok "5 PIN errados frenan a Camila en ese dispositivo" || fail "sin freno por dispositivo"
login mesera 3333 && ok "Camila sigue entrando desde su propio dispositivo"
req admin POST "/api/admin/users/$(uid 'Camila')/unlock" > /dev/null
req otro POST /api/auth/login "{\"pin\":\"3333\",\"userId\":\"$(uid 'Camila')\"}" > /dev/null && ok "el desbloqueo del admin limpia el freno"

step "Mesas y carta"
TABLES=$(req mesera GET /api/tables)
TABLE_ID=$(echo "$TABLES" | jq -r '.tables[] | select(.label=="3") | .id')
QR=$(echo "$TABLES" | jq -r '.tables[] | select(.label=="3") | .qrToken')
[[ $(echo "$TABLES" | jq -r '.tables[] | select(.label=="3") | .state') == libre ]] && ok "mesa 3 libre" || fail "mesa 3 libre"
MENU=$(req mesera GET /api/menu)
pid() { echo "$MENU" | jq -r --arg n "$1" '.categories[].products[] | select(.name==$n) | .id'; }
mid() { echo "$MENU" | jq -r --arg p "$1" --arg m "$2" '.categories[].products[] | select(.name==$p) | .modifierGroups[].modifiers[] | select(.name==$m) | .id'; }
qid() { echo "$MENU" | jq -r --arg p "$1" --arg n "$2" '.categories[].products[] | select(.name==$p) | .quickNotes[] | select(.text==$n) | .id'; }
# code <rol> <método> <ruta> [body]: solo el estado HTTP (para verificar permisos)
code() {
  local body="${4:-}"
  [[ -z "$body" ]] && body='{}'
  curl -s -o /dev/null -w '%{http_code}' -X "$2" -b "$SMOKE_DIR/$1.jar" -H 'content-type: application/json' -d "$body" "$BASE$3"
}
CHORIZO=$(pid 'Chorizo con papitas'); MARGARITA=$(pid 'Margarita'); LIMONADA=$(pid 'Limonada natural')
CERVEZA=$(pid 'Budweiser'); MANDARINA=$(pid 'Jugo de mandarina'); HEINEKEN=$(pid 'Heineken')
ok "carta con $(echo "$MENU" | jq '[.categories[].products[]] | length') productos"
COCINA_ID=$(echo "$MENU" | jq -r '.stations[] | select(.name=="Cocina") | .id')

step "Abrir SSE de cocina"
SSE_FILE="$SMOKE_DIR/sse-cocina.txt"
curl -s -N -b "$SMOKE_DIR/cocina.jar" "$BASE/api/stream?channels=kitchen:$COCINA_ID" > "$SSE_FILE" &
SSE_PID=$!
trap 'kill $SSE_PID 2>/dev/null || true' EXIT
for _ in $(seq 1 20); do grep -q 'event: ready' "$SSE_FILE" 2>/dev/null && break; sleep 0.25; done
grep -q 'event: ready' "$SSE_FILE" && ok "stream listo ($(grep -A1 'event: ready' "$SSE_FILE" | tail -1))" || fail "stream listo ($(grep -A1 'event: ready' "$SSE_FILE" | tail -1))"

step "Abrir mesa y tomar pedido"
DASH_BEFORE=$(req admin GET /api/dashboard/today | jq '.sales')
ORDER=$(req mesera POST "/api/tables/$TABLE_ID/open" '{"guests":2}')
ORDER_ID=$(echo "$ORDER" | jq -r '.id')
ok "orden #$(echo "$ORDER" | jq -r '.number') abierta"
req mesera PATCH "/api/orders/$ORDER_ID" '{"note":"cliente con afán"}' | jq -r '"  nota de la orden: \(.note)"'
ITEMS=$(jq -nc --arg chorizo "$CHORIZO" --arg margarita "$MARGARITA" --arg limonada "$LIMONADA" --arg cerveza "$CERVEZA" \
  --arg casero "$(mid 'Chorizo con papitas' 'Casero')" \
  --arg aji "$(qid 'Chorizo con papitas' 'Ají aparte')" --arg sinpicante "$(qid 'Chorizo con papitas' 'Sin picante')" \
  --arg sal "$(mid 'Margarita' 'Sal')" --arg michelada "$(mid 'Budweiser' 'Michelada')" \
  '{items: [
    {productId: $chorizo, qty: 1, seat: 1, modifierIds: [$casero], quickNoteIds: [$aji, $sinpicante],
     notes: "papitas bien doradas", allergyNote: "alérgica al maní"},
    {productId: $limonada, qty: 1, seat: 1},
    {productId: $margarita, qty: 1, seat: 2, modifierIds: [$sal]},
    {productId: $cerveza, qty: 2, seat: 2, modifierIds: [$michelada]}
  ]}')
req mesera POST "/api/orders/$ORDER_ID/items" "$ITEMS" | jq -r '"  \(.itemIds | length) ítems en borrador, total \(.order.totals.total)"'

step "Validación de modificadores obligatorios"
BAD=$(curl -s -o /dev/null -w '%{http_code}' -b "$SMOKE_DIR/mesera.jar" -H 'content-type: application/json' \
  -d "{\"items\":[{\"productId\":\"$MARGARITA\",\"qty\":1}]}" "$BASE/api/orders/$ORDER_ID/items")
[[ "$BAD" == 400 ]] && ok "margarita sin escarchado -> 400" || fail "margarita sin escarchado -> 400"

step "Enviar a cocina dos veces con la misma Idempotency-Key"
KEY="smoke-$(date +%s)-$RANDOM"
S1=$(req mesera POST "/api/orders/$ORDER_ID/send" '{}' "Idempotency-Key: $KEY")
S2=$(req mesera POST "/api/orders/$ORDER_ID/send" '{}' "Idempotency-Key: $KEY")
[[ "$(echo "$S1" | jq -c '.sent')" == "$(echo "$S2" | jq -c '.sent')" ]] && ok "mismos ítems enviados: $(echo "$S1" | jq '.sent | length')" || fail "mismos ítems enviados: $(echo "$S1" | jq '.sent | length')"
[[ $(echo "$S2" | jq -r '.replayed') == true ]] && ok "segundo envío marcado replayed" || fail "segundo envío marcado replayed"
SENT_COUNT=$(req mesera GET "/api/orders/$ORDER_ID" | jq '[.items[] | select(.status=="sent")] | length')
[[ "$SENT_COUNT" == 4 ]] && ok "sin duplicados: 4 ítems en cocina" || fail "sin duplicados: 4 ítems en cocina"
BATCH=$(echo "$S1" | jq -r '.batchId')

step "SSE de cocina recibe el envío"
for _ in $(seq 1 20); do grep -q '"type":"order.sent"' "$SSE_FILE" && break; sleep 0.25; done
grep -q '"type":"order.sent"' "$SSE_FILE" && ok "evento order.sent en kitchen:$COCINA_ID" || fail "evento order.sent en kitchen:$COCINA_ID"
[[ $(grep -c '"type":"order.sent"' "$SSE_FILE") == 1 ]] && ok "un solo evento (el reenvío no emitió)" || fail "un solo evento (el reenvío no emitió)"

step "Cocina (solo lectura): ticket con notas y alergia separadas, all-day"
TICKETS=$(req cocina GET "/api/kitchen/tickets?stationId=$COCINA_ID")
echo "$TICKETS" | jq -r '.tickets[] | "  ticket #\(.orderNumber) mesa \(.tableLabel) (\(.orderNote)): \([.items[] | "\(.qty)x \(.name)"] | join(", ")) [\(.urgency)]"'
[[ $(echo "$TICKETS" | jq -r --arg o "$ORDER_ID" '.tickets[] | select(.orderId==$o) | .items[] | select(.allergy) | .allergy.note') == "alérgica al maní" ]] && ok "alergia aparte en el ticket" || fail "alergia aparte en el ticket"
[[ $(echo "$TICKETS" | jq -r --arg o "$ORDER_ID" '.tickets[] | select(.orderId==$o) | .items[0].quickNotes | join(",")') == "Ají aparte,Sin picante" ]] && ok "notas rápidas en el ticket" || fail "notas rápidas en el ticket"
req cocina GET "/api/kitchen/all-day?stationId=$COCINA_ID" | jq -r '.items[] | "  all-day: \(.qty) \(.name)"'

step "Ticket con mesera y mesa con minutos en cocina"
[[ -n $(echo "$TICKETS" | jq -r --arg o "$ORDER_ID" '.tickets[] | select(.orderId==$o) | .waiterName // empty' | head -1) ]] && ok "ticket trae la mesera" || fail "ticket sin waiterName"
[[ $(echo "$TICKETS" | jq -r --arg o "$ORDER_ID" '[.tickets[] | select(.orderId==$o) | .pickedItems | type] | unique | join(",")') == array ]] && ok "ticket trae pickedItems" || fail "ticket sin pickedItems"
[[ $(req mesera GET /api/tables | jq -r '.tables[] | select(.label=="3") | .order.kitchenSince // empty') != "" ]] && ok "mesa 3 con kitchenSince" || fail "mesa 3 sin kitchenSince"

step "Cocina no puede escribir (cero clics)"
for spec in "POST /api/kitchen/tickets/$BATCH/pickup" "POST /api/orders/$ORDER_ID/pickup" "POST /api/products/$MANDARINA/sold-out" "POST /api/orders/$ORDER_ID/fire {\"course\":2}"; do
  read -r M P B <<< "$spec"
  C=$(code cocina "$M" "$P" "${B:-}")
  [[ "$C" == 403 ]] && ok "cocina $M $P -> 403" || fail "cocina $M $P -> $C"
done

step "La mesera recoge en el pase"
req mesera POST "/api/kitchen/tickets/$BATCH/pickup" "{\"stationId\":\"$COCINA_ID\"}" | jq -r '"  ticket de cocina recogido: \(.itemIds | length) ítems"'
for _ in $(seq 1 20); do grep -q '"type":"item.picked_up"' "$SSE_FILE" && break; sleep 0.25; done
grep -q '"type":"item.picked_up"' "$SSE_FILE" && ok "evento item.picked_up en cocina (el ticket sale de la pantalla)" || fail "evento item.picked_up"
[[ $(req cocina GET "/api/kitchen/tickets?stationId=$COCINA_ID" | jq --arg o "$ORDER_ID" '[.tickets[] | select(.orderId==$o)] | length') == 0 ]] && ok "ticket fuera de la pantalla de cocina" || fail "ticket sigue en cocina"
UNDO=$(req mesera GET "/api/orders/$ORDER_ID" | jq -r --arg b "$BATCH" --arg s "$COCINA_ID" '[.items[] | select(.status=="picked_up" and .sendBatchId==$b and .stationId==$s) | .id][0]')
req mesera POST "/api/orders/$ORDER_ID/unpickup" "{\"itemIds\":[\"$UNDO\"]}" > /dev/null
T_BACK=$(req cocina GET "/api/kitchen/tickets?stationId=$COCINA_ID" | jq --arg o "$ORDER_ID" '[.tickets[] | select(.orderId==$o)][0]')
[[ $(echo "$T_BACK" | jq '.items | length') == 1 ]] && ok "deshacer recogido: el chorizo vuelve al ticket de cocina" || fail "unpickup no devolvió el plato"
req mesera POST "/api/orders/$ORDER_ID/pickup" "{\"itemIds\":[\"$UNDO\"]}" > /dev/null
[[ $(req mesera GET /api/tables | jq -r '.tables[] | select(.label=="3") | .state') == en_cocina ]] && ok "mesa 3: en_cocina (faltan las bebidas)" || fail "mesa 3 debería seguir en_cocina"
BARRA_ITEMS=$(req mesera GET "/api/orders/$ORDER_ID" | jq -c '[.items[] | select(.status=="sent") | .id]')
req mesera POST "/api/orders/$ORDER_ID/pickup" "{\"itemIds\":$BARRA_ITEMS}" | jq -r '"  bebidas recogidas por ítem: \(.itemIds | length)"'
STATE=$(req mesera GET /api/tables | jq -r '.tables[] | select(.label=="3") | .state')
[[ "$STATE" == ocupada ]] && ok "mesa 3: $STATE (todo recogido)" || fail "mesa 3: $STATE"
req mesera GET /api/pickups/pending | jq -r '"  recordatorio: \(.orders | length) órdenes con ítems sin recoger > \(.lateMin) min"'

step "Agotado en vivo (lo marca la mesera)"
req mesera POST "/api/products/$MANDARINA/sold-out" | jq -r '"  jugo de mandarina: available=\(.available) hasta \(.soldOutUntil)"'
PUB=$(curl -s "$BASE/api/public/menu/$QR")
[[ $(echo "$PUB" | jq -r '.categories[].products[] | select(.name=="Jugo de mandarina") | .available') == false ]] && ok "menú público (QR) muestra el jugo de mandarina agotado" || fail "menú público (QR) muestra el jugo de mandarina agotado"
[[ $(echo "$PUB" | jq 'has("stations")') == false ]] && ok "menú público sin datos internos" || fail "menú público sin datos internos"

step "Cortesía: la limonada va de promo (se preparó igual, se cobra \$0)"
TOTAL_BEFORE=$(req mesera GET "/api/orders/$ORDER_ID" | jq '.totals.total')
LIM_ITEM=$(req mesera GET "/api/orders/$ORDER_ID" | jq -r --arg p "$LIMONADA" '[.items[] | select(.productId==$p)][0].id')
[[ $(code mesera POST "/api/orders/$ORDER_ID/items/$LIM_ITEM/comp" '{"reason":"otro"}') == 400 ]] && ok "cortesía «otro» sin motivo -> 400" || fail "cortesía otro sin motivo"
COMPED=$(req mesera POST "/api/orders/$ORDER_ID/items/$LIM_ITEM/comp" '{"reason":"promo"}')
[[ $(echo "$COMPED" | jq '.totals.comps.count') == 1 && $(echo "$COMPED" | jq '.totals.total') == $((TOTAL_BEFORE - 8000)) ]] && ok "cortesía: total baja 8.000 y queda aparte a precio de carta" || fail "cortesía no ajustó el total"
[[ $(echo "$COMPED" | jq -r --arg i "$LIM_ITEM" '.items[] | select(.id==$i) | "\(.lineTotal):\(.taxAmount):\(.comp.byName)"') == "0:0:Camila" ]] && ok "línea en \$0 sin INC, la dio Camila" || fail "línea de cortesía mal"

step "Pedir la cuenta"
req mesera POST "/api/orders/$ORDER_ID/request-bill" > /dev/null
[[ $(req mesera GET /api/tables | jq -r '.tables[] | select(.label=="3") | .state') == pidio_cuenta ]] && ok "mesa 3: pidio_cuenta" || fail "mesa 3: pidio_cuenta"

step "Caja: cobro dividido por puesto con pagos mixtos"
SESSION=$(req cajero GET /api/cashier/session | jq -r '.session.id // empty')
[[ -z "$SESSION" ]] && req cajero POST /api/cashier/session/open '{"openingFloat":200000}' > /dev/null
BILL=$(req cajero GET "/api/orders/$ORDER_ID/bill")
echo "$BILL" | jq -r '"  total \(.order.totals.total) (INC \(.order.totals.tax)), propina sugerida \(.tips.suggestedAmount)"'
SEAT1=$(echo "$BILL" | jq '.seats[] | select(.seat==1) | .unpaid')
SEAT2=$(echo "$BILL" | jq '.seats[] | select(.seat==2) | .unpaid')
C1=$(req cajero POST "/api/cashier/orders/$ORDER_ID/charges" \
  "{\"split\":{\"kind\":\"seat\",\"seat\":1},\"tenders\":[{\"method\":\"efectivo\",\"amount\":$SEAT1,\"received\":50000}]}" "Idempotency-Key: $KEY-c1")
echo "$C1" | jq -r '"  puesto 1: \(.due) en efectivo, cambio \(.change), cerrada=\(.closed)"'
HALF=$((SEAT2 / 2)); REST=$((SEAT2 - HALF))
C2=$(req cajero POST "/api/cashier/orders/$ORDER_ID/charges" \
  "{\"split\":{\"kind\":\"seat\",\"seat\":2},\"tenders\":[{\"method\":\"nequi\",\"amount\":$HALF,\"reference\":\"NQ123\",\"tip\":3000},{\"method\":\"datafono\",\"amount\":$REST,\"reference\":\"VOUCHER9\"}]}" "Idempotency-Key: $KEY-c2")
echo "$C2" | jq -r '"  puesto 2: \(.due) en nequi+datáfono con propina, cerrada=\(.closed)"'
[[ $(echo "$C2" | jq -r '.closed') == true ]] && ok "orden cerrada al saldar" || fail "orden cerrada al saldar"
DOC_ID=$(echo "$C2" | jq -r '.fiscalDocument.id')

step "Documento equivalente POS simulado"
req cajero GET "/api/fiscal/documents/$DOC_ID" | jq -r '"  \(.number) · total \(.document.total) · INC \(.document.taxTotal) · propina \(.document.tip.amount) · CUDE \(.cude[0:16])… · simulado=\(.document.simulated)"'

[[ $(req cajero GET "/api/fiscal/documents?sessionId=$(req cajero GET /api/cashier/session | jq -r '.session.id')" | jq --arg d "$DOC_ID" '[.[] | select(.id==$d)] | length') == 1 ]] && ok "documento listado en los del turno" || fail "documento fuera del filtro por turno"
[[ $(req cajero GET /api/auth/me | jq -r '.settings.payments.brebKey') == "@comalazul" ]] && ok "llave Bre-B en settings" || fail "sin llave Bre-B"

step "Dashboard refleja la venta"
DASH_AFTER=$(req admin GET /api/dashboard/today | jq '.sales')
TOTAL=$(echo "$BILL" | jq '.order.totals.total')
[[ $((DASH_AFTER - DASH_BEFORE)) == "$TOTAL" ]] && ok "ventas de hoy: $DASH_BEFORE -> $DASH_AFTER (+$TOTAL)" || fail "ventas de hoy: $DASH_BEFORE -> $DASH_AFTER (+$TOTAL)"
req admin GET /api/dashboard/today | jq -r '"  cocina hoy: enviado → recogido promedio \(.kitchen.sentToPickupMinutes.average) min, \(.kitchen.lateCount) tickets tarde"'
req admin GET '/api/dashboard/compare?days=7' | jq -r '"  vs promedio 7 días hasta esta hora: \(.deltaPct.salesVsAvgUntilNow) %"'

step "Cuenta en barra a nombre, sin mesa"
TAB=$(req mesera POST /api/orders '{"channel":"barra","tabName":"Smoke barra"}')
TAB_ID=$(echo "$TAB" | jq -r '.id')
[[ $(code mesera POST /api/orders '{"channel":"barra","tabName":"smoke BARRA"}') == 409 ]] && ok "nombre repetido -> 409 tab_name_taken" || fail "nombre repetido aceptado"
TAB_ITEMS=$(jq -nc --arg h "$HEINEKEN" --arg sola "$(mid 'Heineken' 'Sola')" '{items: [{productId: $h, qty: 1, modifierIds: [$sola]}]}')
req mesera POST "/api/orders/$TAB_ID/send" "$TAB_ITEMS" "Idempotency-Key: $KEY-tab" > /dev/null
[[ $(req mesera GET /api/tables | jq -r --arg o "$TAB_ID" '.tabs[] | select(.order.id==$o) | "\(.tabName):\(.state):\(.order.openedBy.name)"') == "Smoke barra:en_cocina:Camila" ]] && ok "la cuenta sale en la sección Barra del mapa" || fail "cuenta en barra fuera del mapa"
[[ $(req cajero GET /api/cashier/orders | jq -r --arg o "$TAB_ID" '.[] | select(.id==$o) | .tabName') == "Smoke barra" ]] && ok "caja la ve con el nombre" || fail "caja sin la cuenta en barra"
req cajero POST "/api/cashier/orders/$TAB_ID/charges" '{"split":{"kind":"full"},"tenders":[{"method":"efectivo","amount":9000}]}' "Idempotency-Key: $KEY-tabc" | jq -r '"  cuenta en barra cobrada: cerrada=\(.closed)"'

step "Replay de eventos"
req cocina GET "/api/events?after=0&channels=kitchen:$COCINA_ID" | jq -r '"  \(.events | length) eventos de cocina recuperables, lastSeq \(.lastSeq)"'

step "Modo presentación: sesión por marco y guion"
FRAMES=$(req admin POST /api/demo/frames)
TOK=$(echo "$FRAMES" | jq -r '.frames.mesera.token')
[[ $(curl -s -b "$SMOKE_DIR/admin.jar" -H "x-demo-frame: $TOK" "$BASE/api/auth/me" | jq -r '.user.role') == mesero ]] && ok "el marco de mesera usa su sesión aunque haya cookie de admin" || fail "token de marco ignorado"
[[ $(curl -s -o /dev/null -w '%{http_code}' -H "x-demo-frame: ${TOK}x" "$BASE/api/auth/me") == 401 ]] && ok "token alterado -> 401" || fail "token alterado aceptado"
[[ $(curl -s -o /dev/null -w '%{http_code}' "$BASE/api/auth/me?demoFrame=$TOK") == 200 ]] && ok "token en query vale para GET (documento del iframe, SSE)" || fail "token en query rechazado en GET"
[[ $(curl -s -o /dev/null -w '%{http_code}' -X POST -H 'content-type: application/json' -d '{}' "$BASE/api/orders/$ORDER_ID/request-bill?demoFrame=$TOK") == 401 ]] && ok "token en query no vale para escribir -> 401" || fail "token en query aceptado en POST"
for s in pedido barra cortesia agotado qr recoger-parcial recoger-todo cuenta cobro documento dashboard; do
  req admin POST "/api/demo/script/$s" > /dev/null || fail "paso $s"
done
[[ $(req admin POST /api/demo/script/documento | jq -r '.fiscalNumber // empty') != "" ]] && ok "guion completo: mesa 4 cobrada con documento POS" || fail "guion sin documento"
req admin POST /api/demo/reset > /dev/null && ok "demo reiniciada al terminar"
[[ $(curl -s -o /dev/null -w '%{http_code}' -H "x-demo-frame: $TOK" "$BASE/api/auth/me") == 401 ]] && ok "el reinicio revoca los tokens de marco anteriores" || fail "token de marco sobrevivió al reinicio"

step "Stream público del QR"
PUB_SSE="$SMOKE_DIR/sse-publico.txt"
curl -s -N --max-time 3 -H 'Last-Event-ID: 0' "$BASE/api/public/stream/$QR" > "$PUB_SSE" || true
grep -q 'event: ready' "$PUB_SSE" && ok "stream público listo con Last-Event-ID viejo (replay acotado)" || fail "stream público sin ready"
! grep -q '"actorId":"' "$PUB_SSE" && ok "el stream público no expone actorId" || fail "el stream público expone actorId"

step "Tenant demo-simple (sin caja, una estación, QR y carta pública)"
SC=$(cd "$ROOT" && pnpm -s device:code --json --tenant demo-simple --name "smoke simple" | jq -r .code)
req simple POST /api/auth/device "{\"code\":\"$SC\",\"tenant\":\"demo-simple\"}" > /dev/null && ok "dispositivo autorizado en demo-simple"
# El aparato recuerda su tenant: la lista del personal sale sin ?tenant=, y es la de demo-simple (no la de Comal Azul)
SSTAFF=$(req simple GET /api/auth/staff)
[[ $(echo "$SSTAFF" | jq '[.users[] | select(.name=="Julián (caja)")] | length') == 0 && $(echo "$SSTAFF" | jq '.users | length') == 2 ]] && ok "login del aparato usa su tenant (sin ?tenant=) y no lista a Comal Azul" || fail "lista de personal de demo-simple"
# Un navegador autorizado SOLO en demo-simple que pide ?tenant=demo: pide autorizar demo, nunca lista a Comal Azul
CROSS=$(curl -s -b "$SMOKE_DIR/simple.jar" "$BASE/api/auth/staff?tenant=demo")
[[ $(echo "$CROSS" | jq -r '.data.code // .statusMessage') == "device_not_enrolled" && $(echo "$CROSS" | jq -r '.data.tenant') == "demo" && $(echo "$CROSS" | jq '.users | length') == 0 ]] && ok "?tenant=demo sin aparato de demo pide autorizar demo y no lista a Comal Azul" || fail "?tenant= cayó en otro tenant"
# ?tenant=demo-simple explícito sigue funcionando con su cookie
EXPL=$(curl -s -b "$SMOKE_DIR/simple.jar" "$BASE/api/auth/staff?tenant=demo-simple")
[[ $(echo "$EXPL" | jq '.users | length') == 2 ]] && ok "?tenant=demo-simple lista a demo-simple" || fail "?tenant=demo-simple"
# Sin la pista device_tenant, el único tenant con cookie válida es el de este navegador
grep -v 'device_tenant' "$SMOKE_DIR/simple.jar" > "$SMOKE_DIR/simple-sin-hint.jar"
OLD=$(curl -s -b "$SMOKE_DIR/simple-sin-hint.jar" "$BASE/api/auth/staff")
[[ $(echo "$OLD" | jq '.users | length') == 2 && $(echo "$OLD" | jq '[.users[] | select(.name=="Julián (caja)")] | length') == 0 ]] && ok "sin device_tenant lista al único tenant con cookie válida (demo-simple)" || fail "navegador sin pista cayó en otro tenant"
SADMIN=$(echo "$SSTAFF" | jq -r '.users[] | select(.role=="admin") | .id')
req simple POST /api/auth/login "{\"pin\":\"1111\",\"userId\":\"$SADMIN\"}" > /dev/null && ok "login admin de demo-simple"
[[ $(curl -s -o /dev/null -w '%{http_code}' "$BASE/api/public/menu/by-slug/demo-simple") == 200 ]] && ok "carta pública por slug -> 200" || fail "carta pública por slug"
STABLES=$(req simple GET /api/tables)
SQR=$(echo "$STABLES" | jq -r '.tables[0].qrToken')
SMENU=$(req simple GET /api/menu)
SPROD=$(echo "$SMENU" | jq -r '.categories[0].products[0].id')
SORDER=$(curl -s -w '\n%{http_code}' -X POST -H "origin: $BASE" -H 'content-type: application/json' \
  -d "{\"items\":[{\"productId\":\"$SPROD\",\"qty\":1}],\"idempotencyKey\":\"smoke-simple-$(date +%s%N)\"}" "$BASE/api/public/orders/$SQR")
[[ "${SORDER##*$'\n'}" == 200 ]] && ok "pedido QR en demo-simple -> 200" || fail "pedido QR demo-simple -> ${SORDER##*$'\n'}"
SCASH=$(curl -s -w '\n%{http_code}' -b "$SMOKE_DIR/simple.jar" "$BASE/api/cashier/session")
[[ "${SCASH##*$'\n'}" == 404 && $(echo "${SCASH%$'\n'*}" | jq -r '.data.code') == module_disabled ]] && ok "caja apagada: /api/cashier/session -> 404 module_disabled" || fail "caja de demo-simple no está gateada"
for d in $(req simple GET /api/admin/devices | jq -r '.[] | select((.name | startswith("smoke ")) and .revokedAt==null and (.current | not)) | .id'); do
  req simple POST "/api/admin/devices/$d/revoke" > /dev/null
done

step "Limpieza"
for d in $(req admin GET /api/admin/devices | jq -r '.[] | select((.name | startswith("smoke ")) and .revokedAt==null and (.current | not)) | .id'); do
  req admin POST "/api/admin/devices/$d/revoke" > /dev/null
done
ok "dispositivos del smoke revocados (queda el del admin)"

printf '\n\033[32mSmoke test completo.\033[0m Archivos en %s\n' "$SMOKE_DIR"
