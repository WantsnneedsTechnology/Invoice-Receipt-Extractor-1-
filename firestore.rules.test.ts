/**
 * Security Rule Validation Specification for LedgerLens Firestore Rules.
 * Verifies that all 12 Dirty Dozen adversarial payloads violate the rules invariants.
 */

export interface DirtyDozenCase {
  id: number;
  name: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  path: string;
  auth: { uid: string; email_verified: boolean } | null;
  payload?: Record<string, unknown>;
  expected: 'PERMISSION_DENIED';
}

export const DIRTY_DOZEN_PAYLOADS: DirtyDozenCase[] = [
  {
    id: 1,
    name: 'Unauthenticated document access',
    operation: 'get',
    path: '/users/user_1/documents/doc_1',
    auth: null,
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 2,
    name: 'Cross-tenant template list',
    operation: 'list',
    path: '/users/user_2/templates',
    auth: { uid: 'user_1', email_verified: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 3,
    name: 'Unverified email write',
    operation: 'create',
    path: '/users/user_1/templates/tpl_1',
    auth: { uid: 'user_1', email_verified: false },
    payload: { id: 'tpl_1', userId: 'user_1', name: 'Test', docType: 'invoice' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 4,
    name: 'Identity spoofing on create',
    operation: 'create',
    path: '/users/user_1/templates/tpl_1',
    auth: { uid: 'user_1', email_verified: true },
    payload: { id: 'tpl_1', userId: 'user_2', name: 'Spoof', docType: 'invoice' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 5,
    name: 'Shadow ghost field injection',
    operation: 'create',
    path: '/users/user_1/quickAds/qa_1',
    auth: { uid: 'user_1', email_verified: true },
    payload: {
      id: 'qa_1',
      userId: 'user_1',
      label: 'Tax',
      description: 'Tax amount',
      category: 'both',
      isDefault: false,
      isAdmin: true,
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 6,
    name: 'Path ID poisoning',
    operation: 'create',
    path: '/users/user_1/templates/invalid$id..slash',
    auth: { uid: 'user_1', email_verified: true },
    payload: { id: 'invalid$id..slash', userId: 'user_1', name: 'Bad' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 7,
    name: 'Empty fields array on template',
    operation: 'create',
    path: '/users/user_1/templates/tpl_2',
    auth: { uid: 'user_1', email_verified: true },
    payload: {
      id: 'tpl_2',
      userId: 'user_1',
      name: 'Empty',
      docType: 'receipt',
      instructions: '',
      isActive: false,
      fields: [],
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 8,
    name: 'Backdated timestamp forgery',
    operation: 'create',
    path: '/users/user_1/templates/tpl_3',
    auth: { uid: 'user_1', email_verified: true },
    payload: {
      id: 'tpl_3',
      userId: 'user_1',
      name: 'Backdated',
      docType: 'invoice',
      instructions: 'Extract total',
      isActive: false,
      fields: [{ key: 'total', label: 'Total', description: 'Total', isCustom: false }],
      createdAt: '2020-01-01T00:00:00Z',
      updatedAt: '2020-01-01T00:00:00Z',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 9,
    name: 'Immutable docType mutation on update',
    operation: 'update',
    path: '/users/user_1/documents/doc_1',
    auth: { uid: 'user_1', email_verified: true },
    payload: { docType: 'invoice' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 10,
    name: 'Orphaned document without existing template',
    operation: 'create',
    path: '/users/user_1/documents/doc_orphan',
    auth: { uid: 'user_1', email_verified: true },
    payload: { id: 'doc_orphan', userId: 'user_1', templateId: 'missing_tpl' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 11,
    name: 'Orphaned fileChunk without parent document',
    operation: 'create',
    path: '/users/user_1/documents/missing_doc/fileChunks/chunk_0',
    auth: { uid: 'user_1', email_verified: true },
    payload: { id: 'chunk_0', userId: 'user_1', docId: 'missing_doc', chunkIndex: 0, data: 'abc' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 12,
    name: 'Oversized fileChunk payload (>800KB)',
    operation: 'create',
    path: '/users/user_1/documents/doc_1/fileChunks/chunk_0',
    auth: { uid: 'user_1', email_verified: true },
    payload: { id: 'chunk_0', userId: 'user_1', docId: 'doc_1', chunkIndex: 0, data: 'x'.repeat(850000) },
    expected: 'PERMISSION_DENIED',
  },
];
