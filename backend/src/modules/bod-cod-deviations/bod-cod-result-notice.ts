import type {
  BodCodApprovalTrack,
  BodCodResultNoticeContactDTO,
} from './bod-cod-deviation-reports.types';

const regionalContacts = new Map([
  ['ภาคตะวันออก', { extension: '5002', email: 'eimc_eirw@diw.mail.go.th' }],
  ['ภาคตะวันตก', { extension: '5101', email: 'wimc@diw.mail.go.th' }],
  ['ภาคตะวันออกเฉียงเหนือ', { extension: '5301', email: 'neirw@diw.mail.go.th' }],
  ['ภาคใต้', { extension: '5201', email: 'diw.sier@gmail.com' }],
  ['ภาคเหนือ', { extension: '5401', email: 'nimc.poms@diw.mail.go.th' }],
]);

export function resultNoticeContact(
  track: BodCodApprovalTrack,
  region: string | null,
): BodCodResultNoticeContactDTO | null {
  const phone = '02-430-6312';
  if (track === 'CENTRAL') {
    return {
      name: 'กลุ่มเฝ้าระวังและเตือนภัยมลพิษโรงงาน',
      phone,
      extension: '2109',
      email: 'poms.support@diw.mail.go.th',
    };
  }
  const contact = region && regionalContacts.get(region);
  return contact ? { name: 'ศูนย์วิจัยและเตือนภัยมลพิษโรงงาน' + region, phone, ...contact } : null;
}

export interface NoticeOfficerRow {
  actor_prename_th: string | null;
  actor_first_name: string | null;
  actor_last_name: string | null;
  line_name_th: string | null;
  position_type_th: string | null;
  mposition: string | null;
  level_name_th: string | null;
}

const commonTitle = /^(?:นางสาว|นาย|นาง|ดร\.)/u;

export function officerSignature(officer: NoticeOfficerRow) {
  const first = officer.actor_first_name?.trim();
  const last = officer.actor_last_name?.trim();
  // Local accounts can have a single full name, including the title, in first_name.
  const embeddedTitle =
    !officer.actor_prename_th?.trim() && !last ? first?.match(commonTitle)?.[0] : null;
  const name = [embeddedTitle ? first?.slice(embeddedTitle.length).trim() : first, last]
    .filter(Boolean)
    .join(' ');
  const position =
    officer.line_name_th?.trim() || officer.position_type_th?.trim() || officer.mposition?.trim();
  return {
    prename: officer.actor_prename_th?.trim() || embeddedTitle || null,
    signatureName: name || null,
    signaturePosition: position ? position + (officer.level_name_th?.trim() || '') : null,
  };
}

// Older steps stored only the formatted full name. Keep it even if the profile has changed.
export function legacySignature(
  row: NoticeOfficerRow & {
    actor_name: string | null;
    actor_position: string | null;
    actor_username: string | null;
  },
) {
  const profile = officerSignature(row);
  const stored = row.actor_name?.trim();
  let name = profile.signatureName;
  if (stored && stored !== name) {
    // Prefer the longer matching prefix, e.g. a former นางสาว over the current นาง.
    const common = stored.match(commonTitle)?.[0] ?? '';
    const title = profile.prename && stored.startsWith(profile.prename) ? profile.prename : '';
    const withoutTitle = stored.slice(Math.max(common.length, title.length)).trim();
    name = stored === row.actor_username?.trim() ? null : withoutTitle || null;
  }
  return {
    signatureName: name,
    signaturePosition: row.actor_position?.trim() || profile.signaturePosition,
  };
}
