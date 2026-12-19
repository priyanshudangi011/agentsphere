const workspace = '/api/v1/tenants/{tenantId}';
const routes = [
  ['get', '/healthz', 'Check process liveness', '200'],
  ['get', '/readyz', 'Check database readiness', '200'],
  ['post', '/api/v1/auth/login', 'Sign in to a tenant', '200'],
  ['get', '/api/v1/auth/me', 'Read current identity', '200'],
  ['get', workspace + '/dashboard', 'Read workspace metrics', '200'],
  ['get', workspace + '/team', 'Read tenant membership directory', '200'],
  ['get', workspace + '/integrations', 'Inspect provider metadata without credentials', '200'],
  ['get', workspace + '/audit', 'Read recorded tenant audit events', '200'],
  ['get', workspace + '/agents', 'List agents', '200'],
  ['post', workspace + '/agents', 'Create an agent', '201'],
  ['patch', workspace + '/agents/{id}', 'Edit an agent', '200'],
  ['get', workspace + '/workflows', 'List workflows', '200'],
  ['post', workspace + '/workflows', 'Create a workflow draft', '201'],
  ['post', workspace + '/workflows/{id}/versions', 'Save a new draft version', '201'],
  ['post', workspace + '/workflows/{id}/publish', 'Publish the latest draft', '200'],
  ['get', workspace + '/executions', 'List persisted executions', '200'],
  ['get', workspace + '/executions/{id}', 'Inspect checkpoints, steps and approvals', '200'],
  ['post', workspace + '/executions', 'Queue a published workflow', '201'],
  ['post', workspace + '/executions/{id}/run', 'Run a queued execution', '200'],
  ['post', workspace + '/executions/{id}/cancel', 'Cancel an execution', '200'],
  ['get', workspace + '/approvals', 'Read approval inbox', '200'],
  ['post', workspace + '/approvals/{id}/decision', 'Decide a pending approval', '200'],
  ['post', workspace + '/approvals/{id}/resume', 'Resume an approved execution', '200'],
  ['get', workspace + '/knowledge/documents', 'List authorized documents', '200'],
  ['post', workspace + '/knowledge/documents', 'Upload and index a document', '201'],
  ['get', workspace + '/knowledge/vector-search', 'Search tenant-authorized embeddings', '200'],
  ['get', workspace + '/playground', 'List saved conversations', '200'],
  ['post', workspace + '/playground', 'Create a conversation', '201'],
  ['get', workspace + '/playground/{id}/messages', 'Read saved messages', '200'],
  ['post', workspace + '/playground/{id}/messages', 'Generate and save a reply', '201'],
  ['get', workspace + '/budget', 'Read monthly spending and reservations', '200'],
  ['put', workspace + '/budget', 'Set the monthly limit as organization owner', '200'],
  ['get', workspace + '/api-keys', 'List masked API key metadata', '200'],
  ['post', workspace + '/api-keys', 'Issue a scoped API key', '201'],
  ['delete', workspace + '/api-keys/{id}', 'Revoke an API key', '204'],
] as const;

export function openApiDocument() {
  const paths: Record<string, Record<string, unknown>> = {};
  for (const [method, path, summary, status] of routes) {
    const authenticated = path.startsWith('/api/v1/') && path !== '/api/v1/auth/login';
    const parameters = Array.from(path.matchAll(/\{(\w+)\}/g), match => ({
      name: match[1], in: 'path', required: true, schema: { type: 'string' },
    }));
    paths[path] ??= {};
    paths[path][method] = { summary, parameters, security: authenticated ? [{ bearerAuth: [] }] : [],
      responses: { [status]: { description: 'Successful request' },
        ...(authenticated ? { 401: { description: 'Missing or invalid authorization' }, 403: { description: 'Role, scope or tenant access denied' } } : {}) } };
  }
  return { openapi: '3.1.0', info: { title: 'AgentSphere API', version: '1.0.0' },
    components: { securitySchemes: { bearerAuth: { type: 'http', scheme: 'bearer' } } }, paths };
}
