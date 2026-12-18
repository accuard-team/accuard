import { handlers } from '../../../server/handlers.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = (request: Request) => handlers().holderStatus(request);
export const POST = (request: Request) => handlers().holderVerify(request);
