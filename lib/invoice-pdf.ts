import type { CustomerOrder } from '@/lib/types';

function formatPdfCurrency(amount: number, currency: 'PKR' | 'USD'): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  if (currency === 'USD') {
    return `$${safe.toFixed(2)}`;
  }
  return `Rs. ${Math.round(safe).toLocaleString('en-IN')}`;
}

async function loadLogoDataUrl(): Promise<{ dataUrl: string; ratio: number } | null> {
  if (typeof window === 'undefined') return null;
  const candidates = ['/images/ifaqa-logo-transparent.png', '/images/logo.png'];

  for (const src of candidates) {
    try {
      const res = await fetch(src);
      if (!res.ok) continue;
      const blob = await res.blob();
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(new Error('Logo read failed'));
        reader.readAsDataURL(blob);
      });

      const dims = await new Promise<{ w: number; h: number }>((resolve) => {
        const img = new window.Image();
        img.onload = () => resolve({ w: img.naturalWidth || 512, h: img.naturalHeight || 248 });
        img.onerror = () => resolve({ w: 512, h: 248 });
        img.src = dataUrl;
      });

      return { dataUrl, ratio: dims.w / Math.max(1, dims.h) };
    } catch {
      // Try next candidate
    }
  }
  return null;
}

/**
 * Generates and downloads a crisp, high-vector PDF Tax/Retail Invoice with the official
 * IFAQA Herbal Remedies logo, structured billing cards, itemized table, and botanical seal.
 */
export async function downloadOrderInvoicePdf(order: CustomerOrder): Promise<void> {
  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  const pageW = 210;
  const pageH = 297;
  const margin = 15;
  const contentW = pageW - margin * 2;

  // Brand vector palette (matches IFAQA Linen / Forest Plum / Warm Gold)
  const PLUM: [number, number, number] = [30, 58, 47];
  const GOLD: [number, number, number] = [180, 138, 62];
  const SLATE: [number, number, number] = [74, 93, 86];
  const INK: [number, number, number] = [22, 34, 29];
  const LINEN: [number, number, number] = [250, 248, 245];
  const BORDER: [number, number, number] = [220, 229, 223];
  const EMERALD: [number, number, number] = [22, 90, 69];
  const EMERALD_BG: [number, number, number] = [232, 243, 238];
  const AMBER: [number, number, number] = [146, 64, 14];
  const AMBER_BG: [number, number, number] = [254, 243, 199];

  // Top edge vector bands
  doc.setFillColor(...PLUM);
  doc.rect(0, 0, pageW, 4, 'F');
  doc.setFillColor(...GOLD);
  doc.rect(0, 4, pageW, 0.8, 'F');

  // Header: Logo + Dispensary Details (Left)
  let y = 14;
  const logo = await loadLogoDataUrl();
  if (logo) {
    const logoH = 17;
    const logoW = Math.min(44, logoH * logo.ratio);
    doc.addImage(logo.dataUrl, 'PNG', margin, y, logoW, logoH, undefined, 'FAST');
  } else {
    doc.setFont('times', 'bold');
    doc.setFontSize(20);
    doc.setTextColor(...PLUM);
    doc.text('IFAQA HERBAL REMEDIES', margin, y + 10);
  }

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.2);
  doc.setTextColor(...SLATE);
  doc.text('Near Mandi Wali Masjid, Bartha Kayasth Pather', margin, y + 22);
  doc.text('Saharanpur - 247231, Uttar Pradesh, India', margin, y + 26);
  doc.text('Helpline: +91 97298 40336  |  support@ifaqa.in  |  https://ifaqa.in', margin, y + 30);

  // Header: INVOICE Title + Metadata Card (Right)
  const rightCardW = 70;
  const rightCardX = pageW - margin - rightCardW;
  doc.setFont('times', 'bold');
  doc.setFontSize(22);
  doc.setTextColor(...PLUM);
  doc.text('INVOICE', pageW - margin, y + 6, { align: 'right' });

  doc.setFillColor(...LINEN);
  doc.setDrawColor(...BORDER);
  doc.setLineWidth(0.3);
  doc.roundedRect(rightCardX, y + 9, rightCardW, 23, 2, 2, 'FD');

  const issueDate = new Date(order.createdAt || Date.now()).toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });

  doc.setFontSize(8);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(...SLATE);
  doc.text('Order / Invoice No.', rightCardX + 3.5, y + 14.5);
  doc.text('Date Issued', rightCardX + 3.5, y + 20.5);
  doc.text('Payment Status', rightCardX + 3.5, y + 26.5);

  doc.setFont('helvetica', 'bold');
  doc.setTextColor(...INK);
  doc.text(order.orderNumber, pageW - margin - 3.5, y + 14.5, { align: 'right' });
  doc.setFont('helvetica', 'normal');
  doc.text(issueDate, pageW - margin - 3.5, y + 20.5, { align: 'right' });

  const isPaid = order.paymentStatus === 'verified';
  const statusLabel = isPaid ? 'PAID (VERIFIED)' : order.paymentMethod === 'cash_on_delivery' ? 'COD DUE' : order.paymentStatus.toUpperCase();
  const badgeColor = isPaid ? EMERALD : AMBER;
  const badgeBg = isPaid ? EMERALD_BG : AMBER_BG;

  doc.setFillColor(...badgeBg);
  doc.roundedRect(pageW - margin - 31.5, y + 23.2, 28, 5, 1.2, 1.2, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7);
  doc.setTextColor(...badgeColor);
  doc.text(statusLabel, pageW - margin - 17.5, y + 26.6, { align: 'center' });

  // Horizontal divider
  y = 51;
  doc.setDrawColor(...BORDER);
  doc.setLineWidth(0.35);
  doc.line(margin, y, pageW - margin, y);

  // Two Vector Info Cards: Shipping Address (Left) + Payment Summary (Right)
  y = 56;
  const boxGap = 6;
  const boxW = (contentW - boxGap) / 2;
  const boxH = 34;

  // Left Box: Deliver To
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(...BORDER);
  doc.roundedRect(margin, y, boxW, boxH, 2.2, 2.2, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(...GOLD);
  doc.text('BILLED & DELIVERED TO', margin + 4, y + 5.5);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(...INK);
  doc.text(order.shippingAddress.recipientName || order.customerName, margin + 4, y + 11.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.2);
  doc.setTextColor(...SLATE);
  const addrLines = doc.splitTextToSize(
    `${order.shippingAddress.streetAddress}${order.shippingAddress.apartmentSuite ? `, ${order.shippingAddress.apartmentSuite}` : ''}, ${order.shippingAddress.city}, ${order.shippingAddress.stateProvince} - ${order.shippingAddress.postalCode}, ${order.shippingAddress.country}`,
    boxW - 8
  );
  doc.text(addrLines.slice(0, 3), margin + 4, y + 16.5);
  doc.setTextColor(...INK);
  doc.text(
    `Ph: ${order.customerPhone}${order.customerEmail ? `  |  ${order.customerEmail}` : ''}`,
    margin + 4,
    y + 30.5
  );

  // Right Box: Payment & Fulfillment
  const rightBoxX = margin + boxW + boxGap;
  doc.setFillColor(...LINEN);
  doc.setDrawColor(...BORDER);
  doc.roundedRect(rightBoxX, y, boxW, boxH, 2.2, 2.2, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(...GOLD);
  doc.text('PAYMENT & DISPATCH DETAILS', rightBoxX + 4, y + 5.5);

  const methodDisplay =
    order.paymentMethod === 'cash_on_delivery'
      ? 'Cash on Delivery (COD)'
      : `PayU Online${order.payuMode ? ` (${order.payuMode})` : ''}`;

  const detailRows: Array<[string, string]> = [
    ['Payment Method:', methodDisplay],
    ['Transaction Ref:', order.payuMihpayid || order.payuTxnId || order.orderNumber],
    ['Dispatch From:', 'Saharanpur Dispensary (U.P.)'],
    ['Order Lifecycle:', order.orderStatus.toUpperCase()],
  ];

  let dy = y + 11.5;
  for (const [label, val] of detailRows) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(...SLATE);
    doc.text(label, rightBoxX + 4, dy);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(...INK);
    doc.text(String(val).slice(0, 34), rightBoxX + boxW - 4, dy, { align: 'right' });
    dy += 5.8;
  }

  // Itemized Formulations Table
  y = 97;
  const colX = {
    idx: margin + 3,
    name: margin + 12,
    sku: margin + 102,
    qty: margin + 132,
    rate: margin + 153,
    total: pageW - margin - 3,
  };

  const drawTableHeader = (topY: number) => {
    doc.setFillColor(...PLUM);
    doc.roundedRect(margin, topY, contentW, 8.5, 1.5, 1.5, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.8);
    doc.setTextColor(255, 255, 255);
    doc.text('#', colX.idx, topY + 5.7);
    doc.text('REMEDY / FORMULATION', colX.name, topY + 5.7);
    doc.text('SKU', colX.sku, topY + 5.7);
    doc.text('QTY', colX.qty, topY + 5.7, { align: 'right' });
    doc.text('RATE', colX.rate, topY + 5.7, { align: 'right' });
    doc.text('AMOUNT', colX.total, topY + 5.7, { align: 'right' });
  };

  drawTableHeader(y);
  y += 10.5;

  order.items.forEach((item, index) => {
    const wrappedName = doc.splitTextToSize(item.name, 84);
    const rowH = Math.max(9.5, wrappedName.length * 4.4 + 4.5);

    if (y + rowH > pageH - 68) {
      doc.addPage();
      y = 18;
      drawTableHeader(y);
      y += 10.5;
    }

    if (index % 2 === 1) {
      doc.setFillColor(...LINEN);
      doc.rect(margin, y - 1.5, contentW, rowH, 'F');
    }

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.4);
    doc.setTextColor(...SLATE);
    doc.text(String(index + 1), colX.idx, y + 3.5);

    doc.setFont('helvetica', 'bold');
    doc.setTextColor(...INK);
    doc.text(wrappedName, colX.name, y + 3.5);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.8);
    doc.setTextColor(...SLATE);
    doc.text((item.sku || 'IFAQA').slice(0, 16), colX.sku, y + 3.5);

    doc.setFontSize(8.4);
    doc.setTextColor(...INK);
    doc.text(String(item.quantity), colX.qty, y + 3.5, { align: 'right' });
    doc.text(formatPdfCurrency(item.unitPrice, order.currency), colX.rate, y + 3.5, {
      align: 'right',
    });
    doc.setFont('helvetica', 'bold');
    doc.text(formatPdfCurrency(item.totalPrice, order.currency), colX.total, y + 3.5, {
      align: 'right',
    });

    y += rowH;
    doc.setDrawColor(236, 240, 238);
    doc.setLineWidth(0.2);
    doc.line(margin, y - 1.5, pageW - margin, y - 1.5);
  });

  // Totals Card (Right) + Botanical Authenticity Note (Left)
  if (y + 52 > pageH - 25) {
    doc.addPage();
    y = 20;
  }

  y += 6;
  const totalsW = 76;
  const totalsX = pageW - margin - totalsW;

  doc.setFillColor(...LINEN);
  doc.setDrawColor(...BORDER);
  doc.setLineWidth(0.3);
  doc.roundedRect(totalsX, y, totalsW, 34, 2.2, 2.2, 'FD');

  let ty = y + 6.5;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(...SLATE);
  doc.text('Subtotal', totalsX + 4, ty);
  doc.setTextColor(...INK);
  doc.text(formatPdfCurrency(order.subtotal, order.currency), pageW - margin - 4, ty, {
    align: 'right',
  });

  ty += 6.2;
  doc.setTextColor(...SLATE);
  doc.text('Shipping & Handling', totalsX + 4, ty);
  if (order.shippingFee === 0) {
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(...EMERALD);
    doc.text('FREE', pageW - margin - 4, ty, { align: 'right' });
  } else {
    doc.setTextColor(...INK);
    doc.text(formatPdfCurrency(order.shippingFee, order.currency), pageW - margin - 4, ty, {
      align: 'right',
    });
  }

  if (order.discount > 0) {
    ty += 6.2;
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(...SLATE);
    doc.text('Discount', totalsX + 4, ty);
    doc.setTextColor(...EMERALD);
    doc.text(`-${formatPdfCurrency(order.discount, order.currency)}`, pageW - margin - 4, ty, {
      align: 'right',
    });
  }

  // Grand Total Strip inside Totals Box
  const grandY = y + 22;
  doc.setFillColor(...PLUM);
  doc.roundedRect(totalsX + 2.5, grandY, totalsW - 5, 9.5, 1.5, 1.5, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(255, 255, 255);
  doc.text('Grand Total', totalsX + 6, grandY + 6.2);
  doc.text(formatPdfCurrency(order.totalAmount, order.currency), pageW - margin - 6, grandY + 6.2, {
    align: 'right',
  });

  // Left Purity & Care Box + Vector Dispensary Seal
  const noteW = contentW - totalsW - 8;
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(...BORDER);
  doc.roundedRect(margin, y, noteW, 34, 2.2, 2.2, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(...PLUM);
  doc.text('DISPENSARY PURITY GUARANTEE', margin + 4, y + 6.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.6);
  doc.setTextColor(...SLATE);
  const careText = doc.splitTextToSize(
    'Every IFAQA formulation is prepared in small batches in Saharanpur from whole botanicals, dried roots, spices, and natural honey with zero chemical steroids or artificial coloring. Keep lids tightly closed in a cool, dry place.',
    noteW - 32
  );
  doc.text(careText, margin + 4, y + 11.5);

  // Crisp Vector Circular Dispensary Stamp
  const sealX = margin + noteW - 14;
  const sealY = y + 18;
  doc.setDrawColor(...GOLD);
  doc.setLineWidth(0.5);
  doc.circle(sealX, sealY, 10, 'S');
  doc.setDrawColor(...PLUM);
  doc.setLineWidth(0.25);
  doc.circle(sealX, sealY, 8.2, 'S');
  doc.setFont('times', 'bold');
  doc.setFontSize(6.5);
  doc.setTextColor(...PLUM);
  doc.text('IFAQA', sealX, sealY - 1, { align: 'center' });
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(4.6);
  doc.setTextColor(...GOLD);
  doc.text('VERIFIED', sealX, sealY + 2.2, { align: 'center' });
  doc.setFontSize(4.2);
  doc.setTextColor(...SLATE);
  doc.text('SAHARANPUR', sealX, sealY + 5.2, { align: 'center' });

  // Footer
  doc.setDrawColor(...BORDER);
  doc.setLineWidth(0.25);
  doc.line(margin, pageH - 18, pageW - margin, pageH - 18);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.6);
  doc.setTextColor(...SLATE);
  doc.text(
    'Computer-generated retail invoice from IFAQA Herbal Remedies. No physical signature required.',
    margin,
    pageH - 12.5
  );
  doc.text('Thank you for trusting authentic Unani & Ayurvedic care.', pageW - margin, pageH - 12.5, {
    align: 'right',
  });

  doc.save(`IFAQA-Invoice-${order.orderNumber}.pdf`);
}
