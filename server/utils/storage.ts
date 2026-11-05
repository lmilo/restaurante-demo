import { mkdir, readFile, unlink, writeFile } from 'node:fs/promises'
import { dirname, resolve, sep } from 'node:path'
import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3'

/**
 * Almacenamiento de archivos subidos (logos), con dos implementaciones. Port de
 * gestion-glosas/server/utils/almacenamiento.ts.
 *
 * En desarrollo van al disco local (`.data/uploads`), sin credenciales. En producción van a un
 * bucket S3-compatible (Cloudflare R2): el disco de Render es efímero y se borra en cada despliegue.
 * Producción sin variables S3 falla al subir con un error claro; nunca cae a disco en silencio.
 *
 * Los endpoints y el dominio piden guardar o leer una clave y no saben dónde acaba el archivo.
 */

export interface StoredFile {
  body: Buffer
  size: number
  contentType: string
}

export interface Storage {
  put(key: string, data: Buffer, contentType: string): Promise<void>
  get(key: string): Promise<StoredFile | null>
  remove(key: string): Promise<void>
  readonly description: string
}

/** Disco local: solo desarrollo y pruebas */
export class LocalStorage implements Storage {
  readonly description: string

  constructor(private dir: string) {
    this.description = `disco local (${dir})`
  }

  private path(key: string): string {
    const base = resolve(this.dir)
    const full = resolve(base, key)
    // La clave la arma el servidor, pero comprobarlo cierra la puerta a que un cambio futuro deje pasar un ../
    // (con `sep` para que `.data/uploads-otro` no cuente como hijo de `.data/uploads`)
    if (!full.startsWith(base + sep)) throw new Error('Ruta fuera del directorio de archivos permitido')
    return full
  }

  async put(key: string, data: Buffer) {
    const full = this.path(key)
    await mkdir(dirname(full), { recursive: true })
    await writeFile(full, data)
  }

  async get(key: string): Promise<StoredFile | null> {
    const body = await readFile(this.path(key)).catch((e: NodeJS.ErrnoException) => {
      if (e.code === 'ENOENT') return null
      throw e
    })
    // Solo guardamos WebP; en disco el tipo no se persiste
    return body ? { body, size: body.length, contentType: 'image/webp' } : null
  }

  async remove(key: string) {
    await unlink(this.path(key)).catch((e: NodeJS.ErrnoException) => {
      if (e.code !== 'ENOENT') throw e
    })
  }
}

export interface S3Settings {
  endpoint: string
  bucket: string
  accessKeyId: string
  secretAccessKey: string
  region?: string
}

/** Bucket S3-compatible: producción */
export class S3Storage implements Storage {
  readonly description: string
  private client: S3Client
  private bucket: string

  constructor(s: S3Settings) {
    this.bucket = s.bucket
    this.description = `bucket «${s.bucket}»`
    this.client = new S3Client({
      region: s.region || 'auto',
      endpoint: s.endpoint,
      credentials: { accessKeyId: s.accessKeyId, secretAccessKey: s.secretAccessKey },
      // R2 exige el bucket en la ruta, no en el subdominio
      forcePathStyle: true
    })
  }

  async put(key: string, data: Buffer, contentType: string) {
    await this.client.send(new PutObjectCommand({ Bucket: this.bucket, Key: key, Body: data, ContentType: contentType }))
  }

  async get(key: string): Promise<StoredFile | null> {
    try {
      const r = await this.client.send(new GetObjectCommand({ Bucket: this.bucket, Key: key }))
      if (!r.Body) return null
      const body = Buffer.from(await r.Body.transformToByteArray())
      return { body, size: body.length, contentType: r.ContentType || 'application/octet-stream' }
    } catch (error) {
      const name = (error as { name?: string }).name
      if (name === 'NoSuchKey' || name === 'NotFound') return null
      throw error
    }
  }

  async remove(key: string) {
    // Borrar un objeto inexistente en S3 no falla; un error real (red, permisos) sí se propaga
    await this.client.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: key }))
  }
}

export const LOCAL_UPLOADS_DIR = '.data/uploads'

let instance: Storage | null = null

/** Variables NUXT_S3_*, vía runtimeConfig.s3 (los tests y scripts sin Nitro no tienen `useRuntimeConfig`) */
function s3Config(): Partial<S3Settings> {
  const cfg = typeof useRuntimeConfig === 'function' ? (useRuntimeConfig() as { s3?: Partial<S3Settings> }).s3 : undefined
  return cfg ?? {}
}

export function useFileStorage(): Storage {
  if (instance) return instance
  const s3 = s3Config()
  const missing = (['endpoint', 'bucket', 'accessKeyId', 'secretAccessKey'] as const).filter((k) => !s3[k])
  if (missing.length === 4 && process.env.NODE_ENV !== 'production') {
    instance = new LocalStorage(LOCAL_UPLOADS_DIR)
  } else if (missing.length) {
    // Falla al subir, no cae a disco: en Render el logo se perdería en el siguiente despliegue
    const names = missing.map((k) => `NUXT_S3_${k.replace(/[A-Z]/g, (c) => `_${c}`).toUpperCase()}`)
    throw new Error(`Almacenamiento de archivos sin configurar: faltan ${names.join(', ')}.`)
  } else {
    instance = new S3Storage(s3 as S3Settings)
  }
  return instance
}

/** Para las pruebas: fija (o limpia con null) la implementación */
export function setFileStorage(next: Storage | null) {
  instance = next
}
