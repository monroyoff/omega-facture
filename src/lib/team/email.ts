import nodemailer from 'nodemailer';
import { Resend } from 'resend';
import { TEAM_ROLE_DESCRIPTIONS, TEAM_ROLE_LABELS, InvitableTeamRole } from './types';
import { escapeHtml } from '@/lib/security/server-security';

interface SendTeamInviteEmailParams {
  toEmail: string;
  companyName: string;
  invitedByName: string;
  role: InvitableTeamRole;
  inviteUrl: string;
}

export async function sendTeamInvitationEmail(params: SendTeamInviteEmailParams): Promise<{
  sent: boolean;
  provider?: string;
}> {
  const { toEmail, role, inviteUrl } = params;
  const safeCompanyName = escapeHtml(params.companyName);
  const safeInvitedByName = escapeHtml(params.invitedByName);
  const safeInviteUrl = escapeHtml(inviteUrl);
  const roleLabel = escapeHtml(TEAM_ROLE_LABELS[role]);
  const roleDescription = escapeHtml(TEAM_ROLE_DESCRIPTIONS[role]);

  const html = `
<!DOCTYPE html>
<html lang="fr">
<head>
  <meta charset="utf-8">
  <title>Invitation à rejoindre ${safeCompanyName} sur OMEGA FACTURE</title>
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
</head>
<body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; background-color: #f8fafc; margin: 0; padding: 24px; color: #0f172a;">
  <div style="max-width: 580px; margin: 0 auto; background-color: #ffffff; border-radius: 20px; overflow: hidden; border: 1px solid #e2e8f0; box-shadow: 0 10px 25px -5px rgba(0,0,0,0.06);">
    <div style="background: linear-gradient(135deg, #0b1329 0%, #1e293b 100%); padding: 32px; text-align: center;">
      <div style="width: 44px; height: 44px; border-radius: 12px; background: linear-gradient(135deg, #2563eb, #3b82f6); display: inline-block; line-height: 44px; font-size: 22px; font-weight: 900; color: #ffffff; margin-bottom: 10px;">Ω</div>
      <h1 style="color: #ffffff; margin: 0; font-size: 20px; font-weight: 800;">OMEGA FACTURE</h1>
      <p style="color: #94a3b8; margin: 6px 0 0 0; font-size: 12px;">Invitation d'accès collaborateur • Espace Entreprise Centralisé</p>
    </div>

    <div style="padding: 32px;">
      <p style="font-size: 16px; font-weight: 700; color: #0f172a; margin: 0 0 14px 0;">Bonjour,</p>
      <p style="font-size: 14px; line-height: 1.6; color: #475569; margin: 0 0 20px 0;">
        <strong>${safeInvitedByName}</strong> vous invite à rejoindre l'espace de facturation de l'entreprise
        <strong style="color: #1d4ed8;">${safeCompanyName}</strong> sur <strong>OMEGA FACTURE</strong>.
      </p>

      <div style="background: #eff6ff; border: 1px solid #bfdbfe; border-radius: 14px; padding: 16px 18px; margin: 20px 0;">
        <div style="font-size: 11px; text-transform: uppercase; letter-spacing: 1px; color: #1d4ed8; font-weight: 800; margin-bottom: 4px;">
          Rôle attribué dans l'équipe
        </div>
        <div style="font-size: 16px; font-weight: 800; color: #0f172a; margin-bottom: 4px;">${roleLabel}</div>
        <div style="font-size: 12px; color: #475569; line-height: 1.5;">${roleDescription}</div>
      </div>

      <p style="font-size: 13px; line-height: 1.6; color: #475569; margin: 0 0 24px 0;">
        Vous disposerez de vos propres identifiants personnels pour accéder directement aux factures, clients et opérations de <strong>${safeCompanyName}</strong>, sans aucun abonnement supplémentaire à payer.
      </p>

      <div style="text-align: center; margin: 28px 0;">
        <a href="${safeInviteUrl}" target="_blank" rel="noopener noreferrer" style="display: inline-block; background: linear-gradient(135deg, #2563eb, #1d4ed8); color: #ffffff !important; font-size: 14px; font-weight: 700; padding: 14px 30px; border-radius: 12px; text-decoration: none;">
          Accepter l'invitation &amp; Rejoindre ${safeCompanyName} &rarr;
        </a>
      </div>

      <p style="font-size: 11px; color: #94a3b8; word-break: break-all; margin-top: 24px;">
        Ce lien est valable 7 jours. Si le bouton ne fonctionne pas, copiez-collez ce lien dans votre navigateur :<br>
        <a href="${safeInviteUrl}" style="color: #2563eb;">${safeInviteUrl}</a>
      </p>
    </div>

    <div style="background-color: #f8fafc; border-top: 1px solid #e2e8f0; padding: 20px 28px; text-align: center; font-size: 11px; color: #94a3b8;">
      <strong>OMEGA FACTURE</strong> • Gestion &amp; Facturation Pro — Afrique &amp; Diaspora<br>
      © ${new Date().getFullYear()} OMEGA FACTURE. Tous droits réservés.
    </div>
  </div>
</body>
</html>
`;

  const cleanStr = (val?: string) => (val || '').trim().replace(/^["']|["']$/g, '');
  const gmailUser = cleanStr(process.env.GMAIL_USER);
  const gmailPass = cleanStr(process.env.GMAIL_APP_PASSWORD).replace(/\s+/g, '');

  if (gmailUser && gmailPass) {
    try {
      const transporter = nodemailer.createTransport({
        host: 'smtp.gmail.com',
        port: 465,
        secure: true,
        auth: { user: gmailUser, pass: gmailPass },
      });

      const plainSubject = `${params.invitedByName.replace(/[\r\n]/g, ' ')} vous invite à rejoindre ${params.companyName.replace(/[\r\n]/g, ' ')} sur OMEGA FACTURE`;
      await transporter.sendMail({
        from: `"OMEGA FACTURE" <${gmailUser}>`,
        to: toEmail,
        subject: plainSubject,
        html,
      });

      return { sent: true, provider: 'gmail-smtp' };
    } catch (err: any) {
      console.warn('[TeamEmail] Gmail SMTP fallback :', err?.message);
    }
  }

  const resendKey = cleanStr(process.env.RESEND_API_KEY);
  const fromAddress = cleanStr(process.env.EMAIL_FROM) || 'OMEGA FACTURE <onboarding@resend.dev>';
  if (resendKey) {
    try {
      const resend = new Resend(resendKey);
      const plainSubject = `${params.invitedByName.replace(/[\r\n]/g, ' ')} vous invite à rejoindre ${params.companyName.replace(/[\r\n]/g, ' ')} sur OMEGA FACTURE`;
      const { error } = await resend.emails.send({
        from: fromAddress,
        to: [toEmail],
        subject: plainSubject,
        html,
      });
      if (!error) return { sent: true, provider: 'resend' };
    } catch (err: any) {
      console.warn('[TeamEmail] Resend fallback :', err?.message);
    }
  }

  return { sent: false };
}
