import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../jmap-client', () => ({
  jmapClient: {
    accountId: 'acc-1',
    request: vi.fn(),
  },
}));

import { jmapClient } from '../jmap-client';
import {
  getIdentities,
  getSenderIdentities,
  createIdentity,
  updateIdentity,
  deleteIdentity,
  SignatureRefusedError,
} from '../identity';

const mockRequest = jmapClient.request as ReturnType<typeof vi.fn>;

beforeEach(() => {
  vi.clearAllMocks();
});

describe('identity operations', () => {
  describe('getIdentities', () => {
    it('should fetch identities', async () => {
      const identities = [{ id: 'id-1', name: 'Me', email: 'me@example.com' }];
      mockRequest.mockResolvedValue({
        methodResponses: [['Identity/get', { list: identities }, '0']],
      });

      const result = await getIdentities();
      expect(result).toEqual(identities);
      expect(mockRequest).toHaveBeenCalledWith(
        [['Identity/get', { accountId: 'acc-1' }, '0']],
        expect.arrayContaining(['urn:ietf:params:jmap:submission']),
      );
    });
  });

  describe('createIdentity', () => {
    it('should create a new identity', async () => {
      const created = { id: 'id-new', name: 'Work', email: 'work@example.com' };
      // The create echo carries only server-set properties; the API re-reads
      // the full identity afterwards.
      mockRequest
        .mockResolvedValueOnce({
          methodResponses: [['Identity/set', { created: { 'new-identity': { id: 'id-new' } } }, '0']],
        })
        .mockResolvedValueOnce({
          methodResponses: [['Identity/get', { list: [created] }, '0']],
        });

      const result = await createIdentity({ name: 'Work', email: 'work@example.com' });
      expect(result).toEqual(created);
    });

    it('throws SignatureRefusedError when server rejects signature properties', async () => {
      mockRequest.mockResolvedValueOnce({
        methodResponses: [[
          'Identity/set',
          {
            notCreated: {
              'new-identity': {
                type: 'invalidProperties',
                properties: ['htmlSignature'],
                description: 'Signature exceeds server limit',
              },
            },
          },
          '0',
        ]],
      });
      await expect(createIdentity({ name: 'Work', email: 'work@example.com', htmlSignature: 'x'.repeat(3000) }))
        .rejects.toBeInstanceOf(SignatureRefusedError);
    });
  });

  describe('updateIdentity', () => {
    it('should update identity fields', async () => {
      mockRequest.mockResolvedValue({
        methodResponses: [['Identity/set', { updated: {} }, '0']],
      });

      await updateIdentity('id-1', { name: 'Updated Name' });

      const call = mockRequest.mock.calls[0][0][0];
      expect(call[1].update).toEqual({ 'id-1': { name: 'Updated Name' } });
    });

    it('throws SignatureRefusedError when update rejects textSignature', async () => {
      mockRequest.mockResolvedValueOnce({
        methodResponses: [[
          'Identity/set',
          {
            notUpdated: {
              'id-1': {
                type: 'invalidProperties',
                properties: ['textSignature'],
                description: 'Too long',
              },
            },
          },
          '0',
        ]],
      });
      await expect(updateIdentity('id-1', { textSignature: 'x'.repeat(3000) }))
        .rejects.toBeInstanceOf(SignatureRefusedError);
    });
  });

  describe('deleteIdentity', () => {
    it('should destroy an identity', async () => {
      mockRequest.mockResolvedValue({
        methodResponses: [['Identity/set', { destroyed: ['id-1'] }, '0']],
      });

      await deleteIdentity('id-1');

      const call = mockRequest.mock.calls[0][0][0];
      expect(call[1].destroy).toEqual(['id-1']);
    });
  });
});

describe('getSenderIdentities', () => {
  const client = jmapClient as unknown as { currentSession: unknown; getSubmissionAccountIds: () => string[] };
  const session = { accounts: { 'acc-1': { isPersonal: true }, box: { isPersonal: false }, other: { isPersonal: true } } };
  const own = { id: 'id-1', name: 'Me', email: 'me@example.com' };
  const ownAnswer = { methodResponses: [['Identity/get', { list: [own] }, '0']] };

  beforeEach(() => {
    client.currentSession = session;
    client.getSubmissionAccountIds = () => ['acc-1', 'box', 'other'];
  });

  it('adds the addresses of shared accounts, without repeating the login’s own', async () => {
    mockRequest.mockResolvedValueOnce(ownAnswer).mockResolvedValueOnce({
      methodResponses: [['Identity/get', { list: [
        { id: 's', name: 'Support', email: 'support@example.com' },
        { id: 'dup', name: 'Me', email: 'ME@example.com' },
      ] }, '0']],
    });
    const result = await getSenderIdentities();
    expect(result.map((i) => [i.id, i.sharedAccountId])).toEqual([['id-1', undefined], ['s', 'box']]);
    expect(mockRequest.mock.calls[1][0]).toEqual([['Identity/get', { accountId: 'box' }, '0']]);
  });

  it('keeps the login’s own when the shared ones cannot be read', async () => {
    mockRequest.mockResolvedValueOnce(ownAnswer).mockRejectedValueOnce(new Error('offline'));
    expect(await getSenderIdentities()).toEqual([own]);
  });
});
