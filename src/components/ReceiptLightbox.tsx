import { useEffect, useRef } from 'react';
import type { Attachment } from '../types';
import { formatBytes, formatThaiDateTime } from '../lib/format';
import { IconDownload, IconFilePdf, IconLock, IconX } from './Icons';

interface Props {
  attachment: Attachment | null;
  onClose: () => void;
}

export function ReceiptLightbox({ attachment, onClose }: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (attachment && !dialog.open) {
      dialog.showModal();
    } else if (!attachment && dialog.open) {
      dialog.close();
    }
  }, [attachment]);

  const url = attachment ? `/api/attachments/${attachment.id}` : '';
  const isPdf = attachment?.content_type === 'application/pdf';

  return (
    <dialog
      ref={dialogRef}
      className="app-dialog dialog-lg"
      aria-labelledby="lightbox-title"
      onClose={() => onClose()}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
    >
      {attachment && (
        <>
          <div className="dialog-header">
            <div style={{ minWidth: 0 }}>
              <h1
                id="lightbox-title"
                style={{
                  fontSize: '15px',
                  fontWeight: 600,
                  margin: 0,
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}
              >
                {attachment.file_name}
              </h1>
              <div
                style={{
                  fontSize: '12px',
                  color: 'var(--ink-muted)',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '10px',
                  marginTop: '2px',
                  flexWrap: 'wrap',
                }}
              >
                <span>{formatBytes(attachment.file_size)}</span>
                <span>อัปโหลดเมื่อ {formatThaiDateTime(attachment.created_at)}</span>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                  <IconLock size={12} />
                  SHA-256: <span className="mono">{attachment.sha256_hash.slice(0, 12)}</span>
                </span>
              </div>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <a
                href={`${url}?download=1`}
                download={attachment.file_name}
                className="btn btn-sm"
              >
                <IconDownload size={15} />
                ดาวน์โหลด
              </a>
              <button
                type="button"
                className="btn btn-icon btn-sm"
                onClick={onClose}
                aria-label="ปิดหน้าต่างแสดงเอกสาร"
                autoFocus
              >
                <IconX size={16} />
              </button>
            </div>
          </div>

          <div
            style={{
              flex: 1,
              overflow: 'auto',
              background: 'var(--bg-subtle)',
              display: 'grid',
              placeItems: 'center',
              padding: '20px',
              minHeight: '360px',
            }}
          >
            {isPdf ? (
              <div style={{ width: '100%', height: '68vh', display: 'flex', flexDirection: 'column', gap: '12px' }}>
                <iframe
                  src={url}
                  title={attachment.file_name}
                  style={{
                    width: '100%',
                    flex: 1,
                    border: '1px solid var(--border)',
                    borderRadius: '8px',
                    background: '#fff',
                  }}
                />
                <div style={{ textAlign: 'center', fontSize: '12.5px', color: 'var(--ink-muted)' }}>
                  <IconFilePdf size={14} style={{ verticalAlign: 'middle', marginRight: 6 }} />
                  หากเบราว์เซอร์มือถือไม่แสดงตัวอย่าง PDF สามารถกดปุ่ม "ดาวน์โหลด" ด้านบนได้
                </div>
              </div>
            ) : (
              <img
                src={url}
                alt={attachment.file_name}
                style={{
                  maxWidth: '100%',
                  maxHeight: '72vh',
                  objectFit: 'contain',
                  borderRadius: '8px',
                  border: '1px solid var(--border)',
                  background: 'var(--bg-surface)',
                }}
              />
            )}
          </div>
        </>
      )}
    </dialog>
  );
}
