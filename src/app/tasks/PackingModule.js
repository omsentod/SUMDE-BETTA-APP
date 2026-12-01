'use client';

import styles from './tasks.module.css';

const formatIDR = (val) =>
  new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    minimumFractionDigits: 0,
  }).format(val || 0);

export default function PackingModule({
  materials,
  packingLogs,
  criticalMaterialCount,
  onRestockBox,
}) {
  return (
    <div className={styles.viewContainer}>
      <div className={styles.viewHeader}>
        <div className={styles.viewTitleGroup}>
          <h2 className={styles.viewTitle}>Kartu Stok Material Packing & Biaya Kemasan</h2>
          <p className={styles.viewSubtitle}>
            Pantau stok kardus, styrofoam, plastik, oksigen, dan biaya kemasan per paket untuk menjaga kelancaran pengiriman.
          </p>
        </div>

        <div className={styles.viewActions}>
          <button type="button" className={styles.btnPrimary} onClick={onRestockBox}>
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <line x1="12" y1="5" x2="12" y2="19" />
              <line x1="5" y1="12" x2="19" y2="12" />
            </svg>
            <span>Tambah Stok Kardus M (+50)</span>
          </button>
        </div>
      </div>

      {criticalMaterialCount > 0 && (
        <div className={styles.alertCardUrgent}>
          <div className={styles.alertLeft}>
            <div className={styles.alertIcon}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z" />
                <line x1="12" y1="9" x2="12" y2="13" />
                <line x1="12" y1="17" x2="12.01" y2="17" />
              </svg>
            </div>
            <div>
              <h4 className={styles.alertTitle}>Peringatan Batas Kritis Kardus Box Standar (Ukuran M)</h4>
              <p className={styles.alertDesc}>
                Stok fisik tersisa 15 pcs (di bawah batas minimum 25 pcs). Segera buat pesanan ke supplier box sebelum aktivitas packing besok terhenti.
              </p>
            </div>
          </div>
          <button type="button" className={styles.btnAlertAction} onClick={onRestockBox}>
            Restock Cepat
          </button>
        </div>
      )}

      <div className={styles.calcFormulaContainer}>
        <h3 className={styles.calcTitle}>Formula Kalkulasi HPP Pengemasan Ikan Hidup (Per Paket)</h3>
        <p className={styles.calcDesc}>
          Setiap kali staf gudang melakukan scan pesanan di <code>/admin/packing/scan</code>, sistem otomatis membukukan pemotongan bahan kemasan ke kartu stok dan menghitung HPP logistik:
        </p>

        <div className={styles.formulaFlow}>
          <div className={styles.formulaBox}>
            <div className={styles.formulaBoxLabel}>Box Styrofoam S</div>
            <div className={styles.formulaBoxPrice}>Rp 4.500</div>
          </div>
          <span className={styles.formulaPlus}>+</span>
          <div className={styles.formulaBox}>
            <div className={styles.formulaBoxLabel}>Plastik Double</div>
            <div className={styles.formulaBoxPrice}>Rp 1.200</div>
          </div>
          <span className={styles.formulaPlus}>+</span>
          <div className={styles.formulaBox}>
            <div className={styles.formulaBoxLabel}>Gas Oksigen</div>
            <div className={styles.formulaBoxPrice}>Rp 1.500</div>
          </div>
          <span className={styles.formulaPlus}>+</span>
          <div className={styles.formulaBox}>
            <div className={styles.formulaBoxLabel}>Lakban & Label</div>
            <div className={styles.formulaBoxPrice}>Rp 800</div>
          </div>
          <span className={styles.formulaPlus}>=</span>
          <div className={styles.formulaTotalBox}>
            <div className={styles.formulaTotalLabel}>Total HPP Kemasan</div>
            <div className={styles.formulaTotalPrice}>Rp 8.000 / Paket</div>
          </div>
        </div>
      </div>

      <div className={styles.tableContainer}>
        <div className={styles.tableHeaderBar}>
          <h3 className={styles.tableHeaderTitle}>Inventaris Fisik Material Pengemasan</h3>
          <span className={styles.badgeCategory}>{materials.length} Komponen</span>
        </div>
        <div className={styles.tableResponsive}>
          <table className={styles.solidTable}>
            <thead>
              <tr>
                <th>Nama Bahan / Kardus</th>
                <th>Kategori</th>
                <th>Stok Fisik Saat Ini</th>
                <th>Batas Aman (Safety)</th>
                <th>Biaya Satuan (HPP)</th>
                <th>Status Stok</th>
                <th>Catatan Penggunaan</th>
              </tr>
            </thead>
            <tbody>
              {materials.map((mat) => {
                const isCritical = mat.status === 'CRITICAL';
                return (
                  <tr key={mat.id}>
                    <td className={styles.detailBold}>{mat.name}</td>
                    <td>{mat.category}</td>
                    <td className={styles.detailBold}>
                      {mat.currentStock} {mat.unit}
                    </td>
                    <td>
                      {mat.safetyStock} {mat.unit}
                    </td>
                    <td>{formatIDR(mat.unitCost)}</td>
                    <td>
                      {isCritical ? (
                        <span className={styles.statusPillUrgent}>Menipis</span>
                      ) : (
                        <span className={styles.statusPillDone}>Aman</span>
                      )}
                    </td>
                    <td>{mat.note}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      <div className={styles.tableContainer}>
        <div className={styles.tableHeaderBar}>
          <h3 className={styles.tableHeaderTitle}>Log Mutasi Penggunaan Kardus & Kemasan Hari Ini</h3>
          <span className={styles.statusPillDone}>16 Paket Selesai</span>
        </div>
        <div className={styles.tableResponsive}>
          <table className={styles.solidTable}>
            <thead>
              <tr>
                <th>Jam Scan</th>
                <th>Nomor Pesanan</th>
                <th>Penerima & Kota</th>
                <th>Jenis Kardus Dipakai</th>
                <th>Biaya Kardus</th>
                <th>Biaya Oksigen & Plastik</th>
                <th>Total HPP Kemasan</th>
                <th>Staf Packing</th>
              </tr>
            </thead>
            <tbody>
              {packingLogs.map((log) => (
                <tr key={log.id}>
                  <td className={styles.detailBold}>{log.time}</td>
                  <td>
                    <span className={styles.badgeCategory}>{log.orderId}</span>
                  </td>
                  <td>{log.customer}</td>
                  <td>{log.boxUsed}</td>
                  <td>{formatIDR(log.boxCost)}</td>
                  <td>{formatIDR(log.plasticCost + log.oxygenCost + log.labelAndTapeCost)}</td>
                  <td className={styles.detailBold}>{formatIDR(log.totalHppPacking)}</td>
                  <td>{log.packedBy}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
