import type { NextRequest } from 'next/server'
import { finishAccountAuth } from '@/lib/server/account-auth'
export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const GET = (req: NextRequest) => finishAccountAuth(req, 'recovery')
