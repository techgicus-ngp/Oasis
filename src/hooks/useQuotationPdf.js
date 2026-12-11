// lib/useQuotationPdf.js — Download PDF and Send on WhatsApp, for any screen.
import { useRef, useState } from 'react';
import {
  canSharePdf, quotationPdfFile, saveFile, sharePdf, whatsappNumber, whatsappText,
} from "../lib/quotationHtml";

/**
 * Phone / tablet: WhatsApp opens through the share sheet with the PDF
 * attached — pick WhatsApp, pick the chat, send.
 *
 * Laptop / desktop: browsers can't attach a file to WhatsApp, so the PDF
 * downloads and WhatsApp (app or web) opens on the customer's chat with
 * the message typed; drag the downloaded PDF into that chat.
 */
export default function useQuotationPdf() {
  const [busy, setBusy] = useState('');   // '' | 'download' | 'whatsapp'
  const [note, setNote] = useState('');
  const cache = useRef({ key: '', file: null });

  const keyOf = (q) => JSON.stringify(q);

  const fileFor = async (q) => {
    const key = keyOf(q);
    if (cache.current.key === key && cache.current.file) return cache.current.file;
    const file = await quotationPdfFile(q);
    cache.current = { key, file };
    return file;
  };

  const download = async (q) => {
    setBusy('download');
    setNote('');
    try {
      saveFile(await fileFor(q));
    } catch (e) {
      setNote(`Could not create the PDF. ${e?.message || ''}`.trim());
    } finally {
      setBusy('');
    }
  };

  const whatsapp = async (q) => {
    setNote('');

    if (!canSharePdf()) {
      // Desktop: open the tab now, while the click still counts, so the
      // pop-up blocker lets it through; point it at the chat afterwards.
      const tab = window.open('', '_blank');
      setBusy('whatsapp');
      try {
        const file = await fileFor(q);
        saveFile(file);
        const phone = whatsappNumber(q.mobileNumber);
        const url = `https://wa.me/${phone}?text=${encodeURIComponent(whatsappText(q))}`;
        if (tab) tab.location.href = url;
        else window.location.href = url;
        setNote('PDF downloaded — attach it in the WhatsApp chat that just opened.');
      } catch (e) {
        if (tab) tab.close();
        setNote(`Could not create the PDF. ${e?.message || ''}`.trim());
      } finally {
        setBusy('');
      }
      return;
    }

    setBusy('whatsapp');
    try {
      const file = await fileFor(q);
      const result = await sharePdf(file, q);
      if (result === 'needs-tap') setNote('PDF is ready — tap WhatsApp again to send it.');
      else if (result === 'failed') setNote('Sharing failed. Use Download PDF and send it from WhatsApp.');
    } catch (e) {
      setNote(`Could not create the PDF. ${e?.message || ''}`.trim());
    } finally {
      setBusy('');
    }
  };

  return { busy, note, download, whatsapp };
}