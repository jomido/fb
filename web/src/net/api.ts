/** The typed REST client: paths and bodies checked against the generated schema. */

import createClient from 'openapi-fetch';
import type { paths } from './schema';

export type Api = ReturnType<typeof createApi>;

export const createApi = (baseUrl = '') => createClient<paths>({ baseUrl });
