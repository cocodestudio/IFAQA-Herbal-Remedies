/**
 * Zero-dependency Amazon SES v2 REST client signed with WebCrypto AWS Signature v4.
 * Runs natively on Cloudflare Workers & Node.js without @aws-sdk/client-ses.
 */
import type { CustomerOrder, ReturnRequestRecord } from './types';

interface SesEmailInput {
  to: string | string[];
  subject: string;
  html: string;
  text: string;
  replyTo?: string;
}

interface SesSendResult {
  sent: boolean;
  messageId?: string;
  skipped?: boolean;
  error?: string;
}

function getSesConfig() {
  const accessKeyId = (process.env.AWS_SES_ACCESS_KEY_ID || '').trim();
  const secretAccessKey = (process.env.AWS_SES_SECRET_ACCESS_KEY || '').trim();
  const region = (process.env.AWS_SES_REGION || 'us-east-1').trim();
  const fromAddress = (process.env.EMAIL_FROM_ADDRESS || 'orders@ifaqa.in').trim();
  const fromName = (process.env.EMAIL_FROM_NAME || 'IFAQA Herbal Remedies').trim();
  const replyTo = (process.env.EMAIL_REPLY_TO || 'support@ifaqa.in').trim();
  const adminAlertEmail = (process.env.ADMIN_NOTIFY_EMAIL || replyTo || 'support@ifaqa.in').trim();

  return {
    accessKeyId,
    secretAccessKey,
    region,
    fromAddress,
    fromName,
    replyTo,
    adminAlertEmail,
  };
}

export function isSesConfigured(): boolean {
  const cfg = getSesConfig();
  return Boolean(cfg.accessKeyId && cfg.secretAccessKey && cfg.region && cfg.fromAddress);
}

export function getAdminAlertEmailAddress(): string {
  return getSesConfig().adminAlertEmail;
}

export function escapeHtml(input: unknown): string {
  const str = String(input ?? '');
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function toHex(buffer: ArrayBuffer | Uint8Array): string {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  let out = '';
  for (let i = 0; i < bytes.length; i++) {
    out += bytes[i].toString(16).padStart(2, '0');
  }
  return out;
}

async function sha256Hex(message: string): Promise<string> {
  const data = new TextEncoder().encode(message);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return toHex(digest);
}

async function hmacSha256(key: ArrayBuffer | Uint8Array | string, data: string): Promise<ArrayBuffer> {
  const rawKey =
    typeof key === 'string'
      ? new TextEncoder().encode(key)
      : key instanceof Uint8Array
        ? key
        : new Uint8Array(key);

  const cryptoKey = await crypto.subtle.importKey(
    'raw',
    rawKey as BufferSource,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  return crypto.subtle.sign('HMAC', cryptoKey, new TextEncoder().encode(data));
}

async function getAwsSigningKey(
  secretAccessKey: string,
  dateStamp: string,
  region: string,
  service: string
): Promise<ArrayBuffer> {
  const kDate = await hmacSha256(`AWS4${secretAccessKey}`, dateStamp);
  const kRegion = await hmacSha256(kDate, region);
  const kService = await hmacSha256(kRegion, service);
  return hmacSha256(kService, 'aws4_request');
}

function isValidEmail(email?: string): email is string {
  if (!email) return false;
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
}

function formatMoney(amount: number, currency?: string): string {
  const safe = typeof amount === 'number' && Number.isFinite(amount) ? amount : 0;
  if (currency === 'USD') {
    return `$${safe.toFixed(2)}`;
  }
  return `₹${Math.round(safe).toLocaleString('en-IN')}`;
}

function getStorefrontBaseUrl(): string {
  const raw = (
    process.env.NEXT_PUBLIC_STOREFRONT_URL ||
    process.env.NEXT_PUBLIC_SITE_URL ||
    'https://ifaqa.in'
  ).trim();
  return /^https?:\/\//i.test(raw) ? raw.replace(/\/+$/, '') : 'https://ifaqa.in';
}

export async function sendSesEmail(input: SesEmailInput): Promise<SesSendResult> {
  const cfg = getSesConfig();
  if (!cfg.accessKeyId || !cfg.secretAccessKey) {
    return { sent: false, skipped: true, error: 'AWS SES credentials not configured' };
  }

  const rawRecipients = Array.isArray(input.to) ? input.to : [input.to];
  const toAddresses = rawRecipients.map((e) => e.trim()).filter((e) => isValidEmail(e));
  if (toAddresses.length === 0) {
    return { sent: false, skipped: true, error: 'No valid recipient email address' };
  }

  const host = `email.${cfg.region}.amazonaws.com`;
  const canonicalUri = '/v2/email/outbound-emails';
  const endpoint = `https://${host}${canonicalUri}`;

  const payload = JSON.stringify({
    FromEmailAddress: `${cfg.fromName} <${cfg.fromAddress}>`,
    Destination: {
      ToAddresses: toAddresses,
    },
    ReplyToAddresses: [isValidEmail(input.replyTo) ? input.replyTo.trim() : cfg.replyTo],
    Content: {
      Simple: {
        Subject: {
          Data: input.subject,
          Charset: 'UTF-8',
        },
        Body: {
          Html: {
            Data: input.html,
            Charset: 'UTF-8',
          },
          Text: {
            Data: input.text,
            Charset: 'UTF-8',
          },
        },
      },
    },
  });

  try {
    const now = new Date();
    const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
    const dateStamp = amzDate.slice(0, 8);
    const payloadHash = await sha256Hex(payload);

    const canonicalHeaders =
      `content-type:application/json\n` +
      `host:${host}\n` +
      `x-amz-content-sha256:${payloadHash}\n` +
      `x-amz-date:${amzDate}\n`;
    const signedHeaders = 'content-type;host;x-amz-content-sha256;x-amz-date';

    const canonicalRequest = [
      'POST',
      canonicalUri,
      '',
      canonicalHeaders,
      signedHeaders,
      payloadHash,
    ].join('\n');

    const credentialScope = `${dateStamp}/${cfg.region}/ses/aws4_request`;
    const stringToSign = [
      'AWS4-HMAC-SHA256',
      amzDate,
      credentialScope,
      await sha256Hex(canonicalRequest),
    ].join('\n');

    const signingKey = await getAwsSigningKey(cfg.secretAccessKey, dateStamp, cfg.region, 'ses');
    const signature = toHex(await hmacSha256(signingKey, stringToSign));

    const authorizationHeader =
      `AWS4-HMAC-SHA256 Credential=${cfg.accessKeyId}/${credentialScope}, ` +
      `SignedHeaders=${signedHeaders}, Signature=${signature}`;

    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Amz-Date': amzDate,
        'X-Amz-Content-Sha256': payloadHash,
        Authorization: authorizationHeader,
      },
      body: payload,
      signal: AbortSignal.timeout(4500),
    });

    const rawText = await res.text().catch(() => '');
    let resJson: { MessageId?: string; message?: string; Message?: string } = {};
    try {
      resJson = rawText ? (JSON.parse(rawText) as typeof resJson) : {};
    } catch {
      resJson = {};
    }
    const errType = res.headers.get('x-amzn-errortype') || '';

    if (!res.ok) {
      const awsMsg = (resJson.message || resJson.Message || rawText || '').trim().slice(0, 400);
      const detail = [errType, awsMsg].filter(Boolean).join(': ');
      console.warn('[AWS SES Send Error]', res.status, detail || resJson);
      return {
        sent: false,
        error: detail ? `SES HTTP ${res.status} (${detail})` : `SES HTTP ${res.status}`,
      };
    }

    return { sent: true, messageId: resJson.MessageId };
  } catch (err) {
    console.warn('[AWS SES Network Error]', err);
    return {
      sent: false,
      error: err instanceof Error ? err.message : 'SES request failed',
    };
  }
}

function wrapBrandedLayout(title: string, subtitle: string, bodyHtml: string): string {
  const siteUrl = getStorefrontBaseUrl();
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>${escapeHtml(title)}</title>
</head>
<body style="margin:0;padding:0;background-color:#FAF8F5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#16221D;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#FAF8F5;padding:24px 12px;">
    <tr>
      <td align="center">
        <table role="presentation" width="600" cellspacing="0" cellpadding="0" style="max-width:600px;width:100%;background-color:#FFFFFF;border:1px solid #DCE5DF;border-radius:14px;overflow:hidden;">
          <tr>
            <td style="background-color:#0B2D22;padding:24px 28px;border-bottom:3px solid #C7A35D;">
              <div style="font-family:Georgia,'Times New Roman',serif;font-size:20px;font-weight:bold;color:#FFFFFF;letter-spacing:0.6px;">
                IFAQA HERBAL REMEDIES
              </div>
              <div style="font-size:12px;color:#E8D5AE;margin-top:4px;">
                ${escapeHtml(subtitle)}
              </div>
            </td>
          </tr>
          <tr>
            <td style="padding:26px 28px;font-size:14px;line-height:1.6;color:#16221D;">
              ${bodyHtml}
            </td>
          </tr>
          <tr>
            <td style="background-color:#FAF8F5;padding:18px 28px;border-top:1px solid #DCE5DF;font-size:12px;color:#5A6962;line-height:1.5;">
              <strong style="color:#0B2D22;">IFAQA Herbal Remedies</strong><br/>
              Near Mandi Wali Masjid, Bartha Kayasth Pather, Saharanpur - 247231 (U.P.), India<br/>
              Support: <a href="mailto:support@ifaqa.in" style="color:#0B2D22;">support@ifaqa.in</a> · Phone: +91 97298 40336 · <a href="${siteUrl}" style="color:#0B2D22;">${siteUrl.replace(/^https?:\/\//, '')}</a>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

function buildOrderItemsHtml(order: CustomerOrder): string {
  const rows = order.items
    .map(
      (item) => `
      <tr>
        <td style="padding:10px 8px;border-bottom:1px solid #EEF2EF;font-size:13px;color:#16221D;">
          <strong>${escapeHtml(item.name)}</strong>
          ${item.size ? `<div style="font-size:11px;color:#5A6962;">Pack: ${escapeHtml(item.size)}</div>` : ''}
        </td>
        <td align="center" style="padding:10px 8px;border-bottom:1px solid #EEF2EF;font-size:13px;font-family:monospace;color:#16221D;">
          ${item.quantity}
        </td>
        <td align="right" style="padding:10px 8px;border-bottom:1px solid #EEF2EF;font-size:13px;font-family:monospace;font-weight:bold;color:#16221D;">
          ${escapeHtml(formatMoney(item.totalPrice, order.currency))}
        </td>
      </tr>`
    )
    .join('');

  return `
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border-collapse:collapse;margin:16px 0;border:1px solid #DCE5DF;border-radius:8px;">
    <thead>
      <tr style="background-color:#FAF8F5;">
        <th align="left" style="padding:9px 8px;border-bottom:1px solid #DCE5DF;font-size:11px;text-transform:uppercase;color:#5A6962;">Formulation</th>
        <th align="center" style="padding:9px 8px;border-bottom:1px solid #DCE5DF;font-size:11px;text-transform:uppercase;color:#5A6962;">Qty</th>
        <th align="right" style="padding:9px 8px;border-bottom:1px solid #DCE5DF;font-size:11px;text-transform:uppercase;color:#5A6962;">Amount</th>
      </tr>
    </thead>
    <tbody>
      ${rows}
      <tr>
        <td colspan="2" align="right" style="padding:8px;font-size:12px;color:#5A6962;">Shipping</td>
        <td align="right" style="padding:8px;font-size:12px;font-family:monospace;color:#16221D;">
          ${order.shippingFee === 0 ? 'FREE' : escapeHtml(formatMoney(order.shippingFee, order.currency))}
        </td>
      </tr>
      <tr style="background-color:#FAF8F5;">
        <td colspan="2" align="right" style="padding:10px 8px;font-size:13px;font-weight:bold;color:#0B2D22;">Total Amount</td>
        <td align="right" style="padding:10px 8px;font-size:14px;font-family:monospace;font-weight:bold;color:#0B2D22;">
          ${escapeHtml(formatMoney(order.totalAmount, order.currency))}
        </td>
      </tr>
    </tbody>
  </table>`;
}

export async function sendOrderPlacedCustomerEmail(order: CustomerOrder): Promise<SesSendResult> {
  if (!isValidEmail(order.customerEmail)) {
    return { sent: false, skipped: true, error: 'Customer email missing' };
  }

  const siteUrl = getStorefrontBaseUrl();
  const recipientName = order.shippingAddress?.recipientName || order.customerName;
  const paymentBadge =
    order.paymentMethod === 'cash_on_delivery'
      ? `Cash on Delivery (${formatMoney(order.totalAmount, order.currency)} payable on delivery)`
      : `Paid Online (${formatMoney(order.totalAmount, order.currency)} verified)`;

  const bodyHtml = `
    <p style="margin:0 0 12px;">Assalamu Alaikum <strong>${escapeHtml(recipientName)}</strong>,</p>
    <p style="margin:0 0 16px;">
      Thank you for placing your order with <strong>IFAQA Herbal Remedies</strong>. Our Saharanpur dispensary has received your order and will prepare your formulations shortly.
    </p>
    <div style="background-color:#FAF8F5;border:1px solid #DCE5DF;border-radius:10px;padding:14px 16px;margin-bottom:16px;font-size:13px;">
      <div><strong>Order Number:</strong> <span style="font-family:monospace;">${escapeHtml(order.orderNumber)}</span></div>
      <div style="margin-top:4px;"><strong>Payment Status:</strong> ${escapeHtml(paymentBadge)}</div>
      <div style="margin-top:4px;"><strong>Delivery Address:</strong> ${escapeHtml(order.shippingAddress?.streetAddress)}, ${escapeHtml(order.shippingAddress?.city)}, ${escapeHtml(order.shippingAddress?.stateProvince)} - ${escapeHtml(order.shippingAddress?.postalCode)}</div>
    </div>
    ${buildOrderItemsHtml(order)}
    <div style="text-align:center;margin-top:22px;">
      <a href="${siteUrl}/account/orders" style="display:inline-block;background-color:#0B2D22;color:#FFFFFF;text-decoration:none;padding:11px 22px;border-radius:8px;font-size:13px;font-weight:bold;">
        Track Order &amp; Download Invoice
      </a>
    </div>`;

  const text = [
    `IFAQA Herbal Remedies — Order Confirmed`,
    `Order Number: ${order.orderNumber}`,
    `Customer: ${recipientName}`,
    `Payment: ${paymentBadge}`,
    `Total: ${formatMoney(order.totalAmount, order.currency)}`,
    `Track your order: ${siteUrl}/account/orders`,
  ].join('\n');

  return sendSesEmail({
    to: order.customerEmail,
    subject: `Order Confirmed #${order.orderNumber} — IFAQA Herbal Remedies`,
    html: wrapBrandedLayout(
      `Order Confirmed #${order.orderNumber}`,
      'Authentic Classical Herbal Formulations · Order Confirmation',
      bodyHtml
    ),
    text,
  });
}

export async function sendNewOrderAdminAlertEmail(order: CustomerOrder): Promise<SesSendResult> {
  const adminEmail = getAdminAlertEmailAddress();
  if (!isValidEmail(adminEmail)) {
    return { sent: false, skipped: true, error: 'Admin alert email not configured' };
  }

  const adminUrl = (process.env.NEXT_PUBLIC_ADMIN_URL || 'https://admin.ifaqa.in').replace(/\/+$/, '');
  const paymentMode =
    order.paymentMethod === 'cash_on_delivery'
      ? 'Cash on Delivery (COD)'
      : `PayU Online (${order.paymentStatus.toUpperCase()})`;

  const bodyHtml = `
    <p style="margin:0 0 12px;"><strong>New Customer Order Received</strong></p>
    <div style="background-color:#FAF8F5;border:1px solid #DCE5DF;border-radius:10px;padding:14px 16px;margin-bottom:16px;font-size:13px;">
      <div><strong>Order #:</strong> <span style="font-family:monospace;">${escapeHtml(order.orderNumber)}</span></div>
      <div><strong>Customer:</strong> ${escapeHtml(order.customerName)} (${escapeHtml(order.customerPhone)})</div>
      ${order.customerEmail ? `<div><strong>Email:</strong> ${escapeHtml(order.customerEmail)}</div>` : ''}
      <div><strong>Payment:</strong> ${escapeHtml(paymentMode)}</div>
      <div><strong>Ship To:</strong> ${escapeHtml(order.shippingAddress?.streetAddress)}, ${escapeHtml(order.shippingAddress?.city)}, ${escapeHtml(order.shippingAddress?.stateProvince)} - ${escapeHtml(order.shippingAddress?.postalCode)}</div>
    </div>
    ${buildOrderItemsHtml(order)}
    <div style="text-align:center;margin-top:20px;">
      <a href="${adminUrl}/orders/${encodeURIComponent(order.id)}" style="display:inline-block;background-color:#0B2D22;color:#FFFFFF;text-decoration:none;padding:11px 22px;border-radius:8px;font-size:13px;font-weight:bold;">
        Open Order in Admin Portal
      </a>
    </div>`;

  const text = [
    `New Order Received: #${order.orderNumber}`,
    `Customer: ${order.customerName} (${order.customerPhone})`,
    `Payment: ${paymentMode}`,
    `Total: ${formatMoney(order.totalAmount, order.currency)}`,
    `Manage: ${adminUrl}/orders/${order.id}`,
  ].join('\n');

  return sendSesEmail({
    to: adminEmail,
    subject: `[New Order] #${order.orderNumber} (${formatMoney(order.totalAmount, order.currency)}) — ${order.customerName}`,
    html: wrapBrandedLayout(
      `New Order #${order.orderNumber}`,
      'Admin Alert · New Storefront Order',
      bodyHtml
    ),
    text,
  });
}

export async function sendReturnSubmittedEmails(
  record: ReturnRequestRecord,
  customerEmail?: string
): Promise<{ customerSent: boolean; adminSent: boolean }> {
  const siteUrl = getStorefrontBaseUrl();
  const adminUrl = (process.env.NEXT_PUBLIC_ADMIN_URL || 'https://admin.ifaqa.in').replace(/\/+$/, '');
  const typeLabel = record.type === 'replacement' ? 'Replacement' : 'Return (Refund)';
  const itemsListHtml = record.items
    .map(
      (i) =>
        `<li><strong>${escapeHtml(i.name)}</strong> (Qty: ${i.quantity} · ${escapeHtml(formatMoney(i.unitPrice * i.quantity, record.currency))})</li>`
    )
    .join('');

  let customerSent = false;
  const resolvedCustomerEmail = customerEmail || record.customerEmail;

  if (isValidEmail(resolvedCustomerEmail)) {
    const custHtml = `
      <p style="margin:0 0 12px;">Hello <strong>${escapeHtml(record.customerName)}</strong>,</p>
      <p style="margin:0 0 16px;">
        We have received your <strong>${escapeHtml(typeLabel)}</strong> request for Order <strong>#${escapeHtml(record.orderNumber)}</strong>.
      </p>
      <div style="background-color:#FAF8F5;border:1px solid #DCE5DF;border-radius:10px;padding:14px 16px;margin-bottom:16px;font-size:13px;">
        <div><strong>Request Reference:</strong> <span style="font-family:monospace;">${escapeHtml(record.requestNumber)}</span></div>
        <div style="margin-top:4px;"><strong>Reason:</strong> ${escapeHtml(record.reason)}</div>
        ${record.customerNote ? `<div style="margin-top:4px;"><strong>Your Note:</strong> ${escapeHtml(record.customerNote)}</div>` : ''}
        <ul style="margin:10px 0 0;padding-left:18px;">${itemsListHtml}</ul>
      </div>
      <p style="margin:0 0 18px;">Our Saharanpur dispensary desk will review your request and keep you notified via email at every stage.</p>
      <div style="text-align:center;">
        <a href="${siteUrl}/account/orders" style="display:inline-block;background-color:#0B2D22;color:#FFFFFF;text-decoration:none;padding:11px 22px;border-radius:8px;font-size:13px;font-weight:bold;">
          Track Request in My Orders
        </a>
      </div>`;

    const res = await sendSesEmail({
      to: resolvedCustomerEmail,
      subject: `${typeLabel} Request Received (${record.requestNumber}) — IFAQA Herbal Remedies`,
      html: wrapBrandedLayout(
        `${typeLabel} Request ${record.requestNumber}`,
        'Return & Replacement Support',
        custHtml
      ),
      text: `Your ${typeLabel} request ${record.requestNumber} for Order #${record.orderNumber} has been received. Track live at ${siteUrl}/account/orders`,
    });
    customerSent = res.sent;
  }

  let adminSent = false;
  const adminEmail = getAdminAlertEmailAddress();
  if (isValidEmail(adminEmail)) {
    const adminHtml = `
      <p style="margin:0 0 12px;"><strong>New ${escapeHtml(typeLabel)} Request Submitted</strong></p>
      <div style="background-color:#FAF8F5;border:1px solid #DCE5DF;border-radius:10px;padding:14px 16px;margin-bottom:16px;font-size:13px;">
        <div><strong>Request #:</strong> <span style="font-family:monospace;">${escapeHtml(record.requestNumber)}</span></div>
        <div><strong>Order #:</strong> <span style="font-family:monospace;">${escapeHtml(record.orderNumber)}</span></div>
        <div><strong>Customer:</strong> ${escapeHtml(record.customerName)} (${escapeHtml(record.customerPhone)})</div>
        <div><strong>Reason:</strong> ${escapeHtml(record.reason)}</div>
        ${record.customerNote ? `<div><strong>Customer Note:</strong> ${escapeHtml(record.customerNote)}</div>` : ''}
        <ul style="margin:10px 0 0;padding-left:18px;">${itemsListHtml}</ul>
      </div>
      <div style="text-align:center;">
        <a href="${adminUrl}/returns/${encodeURIComponent(record.id)}" style="display:inline-block;background-color:#0B2D22;color:#FFFFFF;text-decoration:none;padding:11px 22px;border-radius:8px;font-size:13px;font-weight:bold;">
          Review Request in Admin Portal
        </a>
      </div>`;

    const res = await sendSesEmail({
      to: adminEmail,
      subject: `[${typeLabel} Request] ${record.requestNumber} for Order #${record.orderNumber}`,
      html: wrapBrandedLayout(
        `New ${typeLabel} Request ${record.requestNumber}`,
        'Admin Alert · Customer Return / Replacement Queue',
        adminHtml
      ),
      text: `New ${typeLabel} request ${record.requestNumber} for Order #${record.orderNumber}. Review at ${adminUrl}/returns/${record.id}`,
    });
    adminSent = res.sent;
  }

  return { customerSent, adminSent };
}

export async function sendOrderCancelledEmails(
  order: CustomerOrder,
  reason?: string
): Promise<{ customerSent: boolean; adminSent: boolean }> {
  const siteUrl = getStorefrontBaseUrl();
  const adminUrl = (process.env.NEXT_PUBLIC_ADMIN_URL || 'https://admin.ifaqa.in').replace(/\/+$/, '');
  const cleanReason = (reason || 'Cancelled by customer before dispensary confirmation').trim();

  let customerSent = false;
  if (isValidEmail(order.customerEmail)) {
    const custHtml = `
      <p style="margin:0 0 12px;">Hello <strong>${escapeHtml(order.customerName)}</strong>,</p>
      <p style="margin:0 0 16px;">
        Your order <strong>#${escapeHtml(order.orderNumber)}</strong> has been cancelled as requested before confirmation.
      </p>
      <div style="background-color:#FAF8F5;border:1px solid #DCE5DF;border-radius:10px;padding:14px 16px;margin-bottom:16px;font-size:13px;">
        <div><strong>Order Number:</strong> <span style="font-family:monospace;">#${escapeHtml(order.orderNumber)}</span></div>
        <div><strong>Order Total:</strong> ${escapeHtml(formatMoney(order.totalAmount, order.currency))}</div>
        <div><strong>Reason:</strong> ${escapeHtml(cleanReason)}</div>
        ${order.paymentMethod === 'credit_card' && order.paymentStatus === 'verified' ? '<div style="margin-top:6px;color:#0B2D22;"><strong>Refund Note:</strong> Prepaid amounts are refunded automatically within 5–7 business days.</div>' : ''}
      </div>
      <div style="text-align:center;">
        <a href="${siteUrl}/account/orders" style="display:inline-block;background-color:#0B2D22;color:#FFFFFF;text-decoration:none;padding:11px 22px;border-radius:8px;font-size:13px;font-weight:bold;">
          View My Orders
        </a>
      </div>`;

    const res = await sendSesEmail({
      to: order.customerEmail,
      subject: `Order Cancelled #${order.orderNumber} — IFAQA Herbal Remedies`,
      html: wrapBrandedLayout(
        `Order Cancelled #${order.orderNumber}`,
        'Order Cancellation Confirmation',
        custHtml
      ),
      text: `Your order #${order.orderNumber} has been cancelled. Reason: ${cleanReason}`,
    });
    customerSent = res.sent;
  }

  let adminSent = false;
  const adminEmail = getAdminAlertEmailAddress();
  if (isValidEmail(adminEmail)) {
    const adminHtml = `
      <p style="margin:0 0 12px;"><strong>Customer Cancelled Order Before Confirmation</strong></p>
      <div style="background-color:#FAF8F5;border:1px solid #DCE5DF;border-radius:10px;padding:14px 16px;margin-bottom:16px;font-size:13px;">
        <div><strong>Order #:</strong> <span style="font-family:monospace;">#${escapeHtml(order.orderNumber)}</span></div>
        <div><strong>Customer:</strong> ${escapeHtml(order.customerName)} (${escapeHtml(order.customerPhone)})</div>
        <div><strong>Total:</strong> ${escapeHtml(formatMoney(order.totalAmount, order.currency))}</div>
        <div><strong>Payment:</strong> ${escapeHtml(order.paymentMethod)} (${escapeHtml(order.paymentStatus)})</div>
        <div><strong>Reason:</strong> ${escapeHtml(cleanReason)}</div>
      </div>
      <div style="text-align:center;">
        <a href="${adminUrl}/orders/${encodeURIComponent(order.id)}" style="display:inline-block;background-color:#0B2D22;color:#FFFFFF;text-decoration:none;padding:11px 22px;border-radius:8px;font-size:13px;font-weight:bold;">
          View Cancelled Order in Admin
        </a>
      </div>`;

    const res = await sendSesEmail({
      to: adminEmail,
      subject: `[Order Cancelled by Customer] #${order.orderNumber} — ${order.customerName}`,
      html: wrapBrandedLayout(
        `Order Cancelled #${order.orderNumber}`,
        'Admin Alert · Customer Cancellation',
        adminHtml
      ),
      text: `Order #${order.orderNumber} was cancelled by ${order.customerName} (${order.customerPhone}). Reason: ${cleanReason}`,
    });
    adminSent = res.sent;
  }

  return { customerSent, adminSent };
}
