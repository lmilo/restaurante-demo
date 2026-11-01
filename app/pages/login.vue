<script setup lang="ts">
const pin = ref('')
const result = ref('')
const { data: staff } = await useFetch<{ users: { id: string; name: string; role: string }[] }>('/api/auth/staff')
const { fetch: refreshSession } = useUserSession()

async function login() {
  try {
    const r = await $fetch<{ user: { name: string; role: string } }>('/api/auth/login', { method: 'POST', body: { pin: pin.value } })
    result.value = `Hola, ${r.user.name} (${r.user.role})`
    await refreshSession()
  } catch (e: unknown) {
    result.value = (e as { data?: { message?: string } }).data?.message ?? 'Error'
  }
}
</script>

<template>
  <main style="font-family: system-ui, sans-serif; padding: 16px">
    <h1>Ingresar con PIN</h1>
    <ul>
      <li v-for="u in staff?.users" :key="u.id">{{ u.name }} · {{ u.role }}</li>
    </ul>
    <form @submit.prevent="login">
      <input v-model="pin" inputmode="numeric" maxlength="4" placeholder="PIN" />
      <button type="submit">Entrar</button>
    </form>
    <p>{{ result }}</p>
  </main>
</template>
