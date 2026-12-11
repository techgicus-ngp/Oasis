// hooks/useQuotationPdf.js — Download PDF and Send on WhatsApp, for any screen.
import { useCallback, useRef, useState } from 'react';
import {
  canSharePdf, quotationPdfFile, saveFile, sharePdf, whatsappNumber, whatsappText,
} from '../lib/quotationHtml';
import { hasBridge, isAndroidWebView, isMobile } from '../lib/fileShare';

/**
 * Android app (APK): Download saves the PDF to Downloads; WhatsApp opens
 *   the customer's chat with the PDF attached.
 * Phone / tablet browser: WhatsApp opens through the share sheet with the
 *   PDF attached — pick WhatsApp, pick the chat, send.
 * Laptop / desktop: browsers can't attach a file to WhatsApp, so the PDF
 *   downloads and WhatsApp (app or web) opens on the customer's chat with
 *   the message typed; drag the downloaded PDF into that chat.
 */
const OLD_APP = 'This version of the app cannot save PDFs. Please update the app.';

export default function useQuotationPdf() {
  const [busy, setBusy] = useState(''); // '' | 'download' | 'whatsapp'
  const [note, setNote] = useState('');
  const cache = useRef({ key: '', file: null });

  const fileFor = useCallback(async (q) => {
    const key = JSON.stringify(q);
    if (cache.current.key === key && cache.current.file) return cache.current.file;
    const file = await quotationPdfFile(q);
    cache.current = { key, file };
    return file;
  }, []);

  const fail = (e) => setNote(`Could not create the PDF. ${e?.message || ''}`.trim());

  const download = useCallback(async (q) => {
    setBusy('download');
    setNote('');
    try {
      const r = await saveFile(await fileFor(q));
      if (r === 'unsupported') setNote(OLD_APP);
      else if (hasBridge()) setNote('PDF saved to Downloads.');
    } catch (e) {
      fail(e);
    } finally {
      setBusy('');
    }
  }, [fileFor]);

  const whatsapp = useCallback(async (q) => {
    setNote('');
    const phone = whatsappNumber(q.mobileNumber);

    /* Desktop browser: no file sharing. Open the tab now, while the click
       still counts, so the pop-up blocker lets it through; point it at
       the chat once the PDF is saved. */
    if (!canSharePdf() && !isAndroidWebView() && !isMobile()) {
      const tab = window.open('', '_blank');
      setBusy('whatsapp');
      try {
        const file = await fileFor(q);
        await saveFile(file);
        const url = `https://wa.me/${phone}?text=${encodeURIComponent(whatsappText(q))}`;
        if (tab) tab.location.href = url;
        else window.location.href = url;
        setNote('PDF downloaded — attach it in the WhatsApp chat that just opened.');
      } catch (e) {
        if (tab) tab.close();
        fail(e);
      } finally {
        setBusy('');
      }
      return;
    }

    /* Android app without the bridge: it can neither save nor share files. */
    if (isAndroidWebView() && !hasBridge()) {
      setNote(OLD_APP);
      return;
    }

    setBusy('whatsapp');
    try {
      const result = await sharePdf(await fileFor(q), q);
      if (result === 'needs-tap') setNote('PDF is ready — tap WhatsApp again to send it.');
      else if (result === 'failed') setNote('Sharing failed. Use Download PDF and send it from WhatsApp.');
    } catch (e) {
      fail(e);
    } finally {
      setBusy('');
    }
  }, [fileFor]);

  return { busy, note, download, whatsapp };
}
