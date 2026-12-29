import { billing, billingUser, withAccount } from "@/lib/server/billing";

export const dynamic = "force-dynamic";

export const GET = withAccount(async (request) => {
  const headers = { "Cache-Control": "private, no-store" };
  try {
    const user = await billingUser(request);
    if (!user) return Response.json(null, { headers });
    const service = await billing();
    const [period, creditBalance] = await Promise.all([
      service.store.activePeriod(user.id, new Date().toISOString(), service.live),
      service.store.creditBalance(user.id, service.live),
    ]);
    const current = period && {
      planId: period.planId,
      planName: service.plan(period.planId)?.name ?? period.planId,
      startsAt: period.startsAt,
      endsAt: period.endsAt,
    };
    return Response.json({ current, creditBalance }, { headers });
  } catch {
    return Response.json(null, { status: 503, headers });
  }
});
