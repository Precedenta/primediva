// Запуск: pnpm seed (нужны DATABASE_URI и PAYLOAD_SECRET, база - после миграций).
import config from '@payload-config'
import { getPayload } from 'payload'

import { seed } from './index'

const payload = await getPayload({ config })
await seed(payload)
