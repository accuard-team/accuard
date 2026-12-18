import { handlers } from '../../../../server/handlers.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = (request: Request) => handlers().registryChallenge(request);
