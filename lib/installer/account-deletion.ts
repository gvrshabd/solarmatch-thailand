import { verifyPassword } from 'better-auth/crypto';
import { installerAuditActor } from './enquiry-workflow';
import { lineUnlinkStatements } from './line-linking';

/** A unique address in the reserved .invalid domain, so nothing can be sent to a deleted account. */
export const deletedInstallerEmail = (userId: string) => `deleted-${userId.replace(/[^a-z0-9-]/gi, '')}@deleted.invalid`;

type Verify = (input: { hash: string; password: string }) => Promise<boolean>;

/**
 * Deletes an installer's sign-in account at their own request (App Store 5.1.1(v), Google Play
 * account deletion). Immediately and in one batch: the password, sessions and recovery tokens are
 * removed, the name and email are erased, the membership ends, and operational records that stored
 * the email are re-labelled with the pseudonymous user ID. The deletion record holds no email.
 *
 * When the company has no remaining owner, it stops receiving new enquiries and
 * its LINE alerts are disconnected. Company billing records (orders, credit ledger, claims) are not
 * erased here: their retention period, and any refund of unused purchased credits, need the owner's
 * legal and finance decision, so the deletion record is marked for operator review.
 */
export async function deleteInstallerAccount(db: D1Database, user: { id: string; email: string }, password: string, verify: Verify = verifyPassword) {
  const credential = await db.prepare("SELECT password FROM installer_auth_account WHERE userId=? AND providerId='credential' AND password IS NOT NULL")
    .bind(user.id).first<{ password: string }>();
  let valid = false;
  try { valid = !!credential && password.length > 0 && await verify({ hash: credential.password, password }); } catch { valid = false; }
  if (!valid) return { error: 'password_incorrect' } as const;

  const member = await db.prepare('SELECT company_id FROM installer_memberships WHERE user_id=?').bind(user.id).first<{ company_id: string }>();
  const companyId = member?.company_id ?? null;
  const pseudonym = installerAuditActor(user.id);
  const now = new Date();
  const at = now.toISOString();
  const id = crypto.randomUUID();
  const results = await db.batch<{company_review_required:number}>([
    // Evaluate the remaining owners inside the transaction, not in a racing preflight read.
    // Leaving staff behind never silently promotes them or leaves intake running unmanaged.
    db.prepare(`INSERT INTO installer_account_deletions(id,user_id,company_id,company_review_required,requested_at)
      VALUES(?,?,?,CASE WHEN ? IS NOT NULL AND NOT EXISTS(
        SELECT 1 FROM installer_memberships WHERE company_id=? AND user_id<>? AND role='owner'
      ) THEN 1 ELSE 0 END,?) RETURNING company_review_required`).bind(id,user.id,companyId,companyId,companyId,user.id,at),
    db.prepare('DELETE FROM installer_memberships WHERE user_id=?').bind(user.id),
    ...(companyId ? [
      ...lineUnlinkStatements(db,companyId,pseudonym,at,true),
      db.prepare(`UPDATE solar_company_partners SET paused=1,updated_at=?,updated_by=? WHERE id=?
        AND EXISTS(SELECT 1 FROM installer_account_deletions WHERE id=? AND company_review_required=1)`).bind(at,pseudonym,companyId,id),
      db.prepare(`UPDATE installer_share_tokens SET revoked_at=? WHERE revoked_at IS NULL
        AND delivery_id IN(SELECT id FROM lead_recipient_deliveries WHERE partner_id=?)
        AND EXISTS(SELECT 1 FROM installer_account_deletions WHERE id=? AND company_review_required=1)`).bind(at,companyId,id),
    ] : []),
    db.prepare('DELETE FROM installer_auth_session WHERE userId=?').bind(user.id),
    db.prepare('DELETE FROM installer_auth_account WHERE userId=?').bind(user.id),
    db.prepare('DELETE FROM installer_auth_verification WHERE value=? OR identifier=?').bind(user.id, user.email),
    db.prepare('UPDATE solar_company_partners SET created_by=CASE WHEN created_by=? THEN ? ELSE created_by END,updated_by=CASE WHEN updated_by=? THEN ? ELSE updated_by END WHERE created_by=? OR updated_by=?')
      .bind(user.email, pseudonym, user.email, pseudonym, user.email, user.email),
    db.prepare('UPDATE installer_share_tokens SET created_by=? WHERE created_by=?').bind(pseudonym, user.email),
    db.prepare('UPDATE audit_events SET actor_email=? WHERE actor_email=?').bind(pseudonym, user.email),
    db.prepare("UPDATE installer_auth_user SET name='',email=?,emailVerified=0,image=NULL,updatedAt=? WHERE id=?").bind(deletedInstallerEmail(user.id), now.getTime(), user.id),
    db.prepare(`INSERT INTO audit_events(id,actor_email,action,entity_type,entity_id,next_json,created_at)
      SELECT ?,?,'installer.account-deleted','installer_platform',?,
        json_object('companyReviewRequired',json(CASE company_review_required WHEN 1 THEN 'true' ELSE 'false' END)),?
      FROM installer_account_deletions WHERE id=?`)
      .bind(crypto.randomUUID(),pseudonym,companyId??user.id,at,id),
  ]);
  return { ok: true, companyReviewRequired: results[0].results[0].company_review_required===1 } as const;
}
