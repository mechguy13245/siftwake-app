import { redirect } from 'next/navigation'

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ message?: string }>
}) {
  const { message } = await searchParams
  redirect(message === 'cancelled' || message === 'confirm' ? '/?message=' + message : '/')
}
