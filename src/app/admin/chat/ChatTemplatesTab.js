'use client';

import MobileActionSheet from './MobileActionSheet';
import { getTemplatePosLabel } from './chatUtils';
import styles from './chat.module.css';

const POS_FILTERS = [
  { id: 'ALL', label: 'Semua' },
  { id: 'PRODUCT', label: 'Detail Produk' },
  { id: 'VIP_GALLERY', label: 'VIP Gallery' },
  { id: 'CHECKOUT', label: 'Checkout' },
  { id: 'GLOBAL', label: 'Global / Umum' },
];

export default function ChatTemplatesTab({
  templates,
  loadingTemplates,
  templatePosFilter,
  onChangeFilter,
  onOpenAdd,
  onOpenEdit,
  onDelete,
  modalOpen,
  onCloseModal,
  editingTemplate,
  templateForm,
  setTemplateForm,
  onSaveTemplate,
  savingTemplate,
}) {
  const filteredTemplates = templates.filter((t) => {
    if (templatePosFilter === 'ALL') return true;
    return t.targetPos === templatePosFilter;
  });

  const countByPos = (posId) => {
    if (posId === 'ALL') return templates.length;
    return templates.filter((t) => t.targetPos === posId).length;
  };

  return (
    <div className={styles.tabPageShell}>
      <div className={styles.templatesPageContainer}>
        {/* Toolbar & Header Section */}
        <div className={styles.templatesHeaderCard}>
          <div className={styles.templatesHeaderTop}>
            <div>
              <span className={styles.sectionEyebrow}>Otomatisasi &amp; Balasan Cepat</span>
              <h2 className={styles.templatesSectionTitle}>
                Template Q&amp;A Pelanggan
              </h2>
              <p className={styles.templatesSectionDesc}>
                Pertanyaan cepat untuk pembeli yang juga muncul sebagai pintasan Balasan Cepat Admin.
              </p>
            </div>

            <button type="button" className={styles.addBtn} onClick={onOpenAdd}>
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <line x1="12" y1="5" x2="12" y2="19" />
                <line x1="5" y1="12" x2="19" y2="12" />
              </svg>
              <span>Tambah Template</span>
            </button>
          </div>

          <div className={styles.templatesFilterScroller} role="tablist" aria-label="Filter posisi template">
            {POS_FILTERS.map((pos) => {
              const count = countByPos(pos.id);
              const isActive = templatePosFilter === pos.id;
              return (
                <button
                  key={pos.id}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  className={`${styles.posFilterPill} ${
                    isActive ? styles.posFilterPillActive : ''
                  }`}
                  onClick={() => onChangeFilter(pos.id)}
                >
                  <span>{pos.label}</span>
                  <span className={styles.posFilterCount}>{count}</span>
                </button>
              );
            })}
          </div>
        </div>

        {loadingTemplates ? (
          <div className={styles.tabStateBox}>
            <span className={styles.emptyStateSubtitle}>Memuat template pertanyaan...</span>
          </div>
        ) : filteredTemplates.length === 0 ? (
          <div className={styles.tabStateBox}>
            <svg className={styles.emptyStateIcon} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
              <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
              <polyline points="14 2 14 8 20 8" />
              <line x1="16" y1="13" x2="8" y2="13" />
              <line x1="16" y1="17" x2="8" y2="17" />
            </svg>
            <div className={styles.emptyStateTitle}>
              {templatePosFilter === 'ALL'
                ? 'Belum Ada Template Pertanyaan'
                : `Belum Ada Template untuk ${getTemplatePosLabel(templatePosFilter)}`}
            </div>
            <div className={styles.emptyStateSubtitle}>
              {templatePosFilter === 'ALL'
                ? 'Buat template pertanyaan pertama agar pembeli bisa bertanya dengan satu ketukan.'
                : 'Pilih filter lain atau tambahkan template baru khusus untuk halaman ini.'}
            </div>
            <button type="button" className={styles.addBtn} onClick={onOpenAdd}>
              Tambah Template Baru
            </button>
          </div>
        ) : (
          <div className={styles.templatesGrid}>
            {filteredTemplates.map((t) => (
              <article key={t.id} className={styles.templateCard}>
                <div className={styles.templateCardTop}>
                  <div className={styles.templateTitleGroup}>
                    <h3 className={styles.templateCardTitle}>{t.chipLabel}</h3>
                    <div className={styles.templateBadgeGroup}>
                      <span className={styles.posBadge}>
                        {getTemplatePosLabel(t.targetPos)}
                      </span>
                      <span
                        className={
                          t.isAutoReply ? styles.autoReplyBadgeSmall : styles.manualReplyBadgeSmall
                        }
                      >
                        {t.isAutoReply ? 'Auto-Reply' : 'Manual'}
                      </span>
                    </div>
                  </div>

                  <span
                    className={`${styles.templateStatusPill} ${
                      t.isActive
                        ? styles.templateStatusPillActive
                        : styles.templateStatusPillInactive
                    }`}
                  >
                    <span className={styles.templateStatusDot} />
                    {t.isActive ? 'Aktif' : 'Nonaktif'}
                  </span>
                </div>

                <div className={styles.templateBodyBlocks}>
                  <div className={styles.templateQuestionBlock}>
                    <span className={styles.cardSectionBadge}>Pertanyaan Pembeli</span>
                    <p className={styles.templateMessage}>{t.messageText}</p>
                  </div>

                  <div className={styles.templateAnswerQuote}>
                    <span className={styles.cardSectionBadge}>Jawaban Toko / Balasan Cepat</span>
                    <p className={styles.templateMessage}>
                      {t.answerText ? (
                        t.answerText
                      ) : (
                        <em className={styles.emptyAnswerItalic}>Belum ada jawaban otomatis</em>
                      )}
                    </p>
                  </div>
                </div>

                <div className={styles.templateCardFooter}>
                  <span className={styles.templateOrderMeta}>Urutan #{t.sortOrder || 0}</span>

                  <div className={styles.templateActions}>
                    <button
                      type="button"
                      className={styles.editBtn}
                      onClick={() => onOpenEdit(t)}
                    >
                      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                        <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
                        <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
                      </svg>
                      <span>Ubah</span>
                    </button>
                    <button
                      type="button"
                      className={styles.deleteBtn}
                      onClick={() => onDelete(t)}
                    >
                      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                        <polyline points="3 6 5 6 21 6" />
                        <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
                      </svg>
                      <span>Hapus</span>
                    </button>
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}

        <MobileActionSheet
          open={modalOpen}
          onClose={onCloseModal}
          title={
            editingTemplate
              ? 'Ubah Template Q&A'
              : 'Tambah Template Q&A'
          }
          subtitle="Konfigurasi chip pertanyaan dan jawaban otomatis toko"
          maxWidthVariant="wide"
        >
          <form onSubmit={onSaveTemplate} className={styles.modalForm}>
            <div className={styles.formGroup}>
              <label htmlFor="tmpl-chip-label" className={styles.formLabel}>
                Label Tombol / Chip
              </label>
              <input
                id="tmpl-chip-label"
                type="text"
                placeholder="Contoh: Garansi 100% DOA / Video Flaring"
                className={styles.formInput}
                value={templateForm.chipLabel}
                onChange={(e) => setTemplateForm({ ...templateForm, chipLabel: e.target.value })}
                required
              />
            </div>

            <div className={styles.templateFormRow2}>
              <div className={styles.formGroup}>
                <label htmlFor="tmpl-target-pos" className={styles.formLabel}>
                  Target Posisi Halaman
                </label>
                <select
                  id="tmpl-target-pos"
                  className={styles.formSelect}
                  value={templateForm.targetPos}
                  onChange={(e) => setTemplateForm({ ...templateForm, targetPos: e.target.value })}
                >
                  <option value="PRODUCT">Detail Produk (/produk/[id])</option>
                  <option value="VIP_GALLERY">VIP Gallery Chamber</option>
                  <option value="CHECKOUT">Keranjang &amp; Checkout</option>
                  <option value="GLOBAL">Widget Mengambang Umum</option>
                  <option value="ALL">Semua Posisi Halaman</option>
                </select>
              </div>

              <div className={styles.formGroup}>
                <label htmlFor="tmpl-sort-order" className={styles.formLabel}>
                  Urutan Tampil
                </label>
                <input
                  id="tmpl-sort-order"
                  type="number"
                  inputMode="numeric"
                  className={styles.formInput}
                  value={templateForm.sortOrder}
                  onChange={(e) =>
                    setTemplateForm({
                      ...templateForm,
                      sortOrder: parseInt(e.target.value, 10) || 0,
                    })
                  }
                />
              </div>
            </div>

            <div className={styles.formGroup}>
              <label htmlFor="tmpl-message-text" className={styles.formLabel}>
                Teks Pertanyaan Pelanggan (Wajib)
              </label>
              <textarea
                id="tmpl-message-text"
                rows={2}
                placeholder="Isi pertanyaan lengkap yang otomatis dikirim saat pembeli mengeklik chip ini..."
                className={styles.formTextarea}
                value={templateForm.messageText}
                onChange={(e) => setTemplateForm({ ...templateForm, messageText: e.target.value })}
                required
              />
            </div>

            <div className={styles.formGroup}>
              <label htmlFor="tmpl-answer-text" className={styles.formLabel}>
                Jawaban Toko / Balasan Cepat Admin
              </label>
              <textarea
                id="tmpl-answer-text"
                rows={3}
                placeholder="Jawaban resmi toko yang dibalas otomatis ke pembeli dan tampil di Balasan Cepat..."
                className={styles.formTextarea}
                value={templateForm.answerText}
                onChange={(e) => setTemplateForm({ ...templateForm, answerText: e.target.value })}
              />
            </div>

            <div className={styles.switchListGroup}>
              <label htmlFor="isAutoReplyToggle" className={styles.switchRowCard}>
                <div className={styles.switchRowText}>
                  <span className={styles.switchRowTitle}>Auto-Reply Bot</span>
                  <span className={styles.switchRowDesc}>
                    Kirim jawaban di atas secara otomatis saat template diklik pembeli
                  </span>
                </div>
                <input
                  type="checkbox"
                  id="isAutoReplyToggle"
                  className={styles.toggleSwitchInput}
                  checked={templateForm.isAutoReply}
                  onChange={(e) =>
                    setTemplateForm({ ...templateForm, isAutoReply: e.target.checked })
                  }
                />
              </label>

              <label htmlFor="isActiveToggle" className={styles.switchRowCard}>
                <div className={styles.switchRowText}>
                  <span className={styles.switchRowTitle}>Aktifkan Template</span>
                  <span className={styles.switchRowDesc}>
                    Tampilkan chip pertanyaan ini di widget chat pelanggan
                  </span>
                </div>
                <input
                  type="checkbox"
                  id="isActiveToggle"
                  className={styles.toggleSwitchInput}
                  checked={templateForm.isActive}
                  onChange={(e) =>
                    setTemplateForm({ ...templateForm, isActive: e.target.checked })
                  }
                />
              </label>
            </div>

            <div className={styles.modalFooter}>
              <button type="button" className={styles.btnCancel} onClick={onCloseModal}>
                Batal
              </button>
              <button type="submit" disabled={savingTemplate} className={styles.btnSubmit}>
                {savingTemplate ? 'Menyimpan...' : 'Simpan Template'}
              </button>
            </div>
          </form>
        </MobileActionSheet>
      </div>
    </div>
  );
}
