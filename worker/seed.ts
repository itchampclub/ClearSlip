import { hashPassword } from './security.ts';

let seededInIsolate = false;

export async function ensureSeeded(db: D1Database): Promise<void> {
  if (seededInIsolate) return;
  const existing = await db.prepare(`SELECT id FROM users LIMIT 1`).first();
  if (existing) {
    seededInIsolate = true;
    return;
  }

  const password = 'demo-clearslip';
  await db.batch(await buildDemoSeed(db, {
    accounts: sampleAccounts(),
    passwords: { admin: password, manager: password, accounting: password, employee: password, employee2: password },
  }));
  seededInIsolate = true;
}

export function sampleAccounts(adminEmail = 'admin@example.com') {
  return {
    admin: adminEmail,
    manager: 'mgr@example.com',
    accounting: 'acc@example.com',
    employee: 'emp@example.com',
    employee2: 'emp2@example.com',
  };
}

type SampleAccounts = ReturnType<typeof sampleAccounts>;
type SeedValue = string | number | null;
type SeedWriter<T> = { prepare(sql: string): { bind(...values: SeedValue[]): T } };

export async function buildDemoSeed<T>(
  db: SeedWriter<T>,
  { accounts, passwords }: { accounts: SampleAccounts; passwords: SampleAccounts }
): Promise<T[]> {
  const [admin, manager, accounting, employee, employee2] = await Promise.all([
    hashPassword(passwords.admin),
    hashPassword(passwords.manager),
    hashPassword(passwords.accounting),
    hashPassword(passwords.employee),
    hashPassword(passwords.employee2),
  ]);
  const hashes = { admin, manager, accounting, employee, employee2 };

  const stmts: T[] = [
    db
      .prepare(
        `INSERT OR IGNORE INTO users
         (id, employee_code, email, name, department, position, role, manager_id, bank_name, bank_account_no, bank_account_name, password_hash, password_salt)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .bind(
        'usr_admin',
        'EMP-001',
        accounts.admin,
        'ผู้ดูแลระบบตัวอย่าง',
        'ฝ่ายปฏิบัติการและระบบ',
        'ผู้ดูแลระบบและผู้อำนวยการฝ่าย',
        'admin',
        null,
        'ธนาคารกสิกรไทย (KBANK)',
        '',
        'ผู้ดูแลระบบตัวอย่าง',
        hashes.admin.hash,
        hashes.admin.salt
      ),
    db
      .prepare(
        `INSERT OR IGNORE INTO users
         (id, employee_code, email, name, department, position, role, manager_id, bank_name, bank_account_no, bank_account_name, password_hash, password_salt)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .bind(
        'usr_mgr',
        'EMP-012',
        accounts.manager,
        'หัวหน้างานตัวอย่าง',
        'ฝ่ายพัฒนาธุรกิจ',
        'ผู้จัดการฝ่ายพัฒนาธุรกิจ',
        'manager',
        'usr_admin',
        'ธนาคารไทยพาณิชย์ (SCB)',
        '',
        'หัวหน้างานตัวอย่าง',
        hashes.manager.hash,
        hashes.manager.salt
      ),
    db
      .prepare(
        `INSERT OR IGNORE INTO users
         (id, employee_code, email, name, department, position, role, manager_id, bank_name, bank_account_no, bank_account_name, password_hash, password_salt)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .bind(
        'usr_acc',
        'EMP-019',
        accounts.accounting,
        'เจ้าหน้าที่บัญชีตัวอย่าง',
        'ฝ่ายบัญชีและการเงิน',
        'นักบัญชีอาวุโส',
        'accounting',
        'usr_admin',
        'ธนาคารกรุงเทพ (BBL)',
        '',
        'เจ้าหน้าที่บัญชีตัวอย่าง',
        hashes.accounting.hash,
        hashes.accounting.salt
      ),
    db
      .prepare(
        `INSERT OR IGNORE INTO users
         (id, employee_code, email, name, department, position, role, manager_id, bank_name, bank_account_no, bank_account_name, password_hash, password_salt)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .bind(
        'usr_emp',
        'EMP-045',
        accounts.employee,
        'พนักงานตัวอย่าง 1',
        'ฝ่ายพัฒนาธุรกิจ',
        'เจ้าหน้าที่พัฒนาธุรกิจอาวุโส',
        'employee',
        'usr_mgr',
        'ธนาคารกสิกรไทย (KBANK)',
        '',
        'พนักงานตัวอย่าง 1',
        hashes.employee.hash,
        hashes.employee.salt
      ),
    db
      .prepare(
        `INSERT OR IGNORE INTO users
         (id, employee_code, email, name, department, position, role, manager_id, bank_name, bank_account_no, bank_account_name, password_hash, password_salt)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .bind(
        'usr_emp2',
        'EMP-052',
        accounts.employee2,
        'พนักงานตัวอย่าง 2',
        'ฝ่ายพัฒนาธุรกิจ',
        'วิศวกรฝ่ายขาย',
        'employee',
        'usr_mgr',
        'ธนาคารกรุงไทย (KTB)',
        '',
        'พนักงานตัวอย่าง 2',
        hashes.employee2.hash,
        hashes.employee2.salt
      ),
  ];

  // Sample claims across all statuses and types
  const claims = [
    {
      id: 'clm_seed_01',
      claim_no: 'EXP-202611-0001',
      user_id: 'usr_emp',
      title: 'ค่าเดินทางพบลูกค้านิคมอุตสาหกรรมอมตะซิตี้ ชลบุรี',
      expense_type: 'travel',
      category: 'ค่าเดินทางและที่พัก',
      cost_center: 'BD-EAST',
      description: 'เดินทางนำเสนอระบบและตรวจหน้างานบริษัทตัวอย่าง',
      incurred_date: '2026-11-18',
      total_amount: 2480.0,
      status: 'pending_approval',
      submitted_at: '2026-11-19T09:15:00Z',
      approved_by: null,
      approved_at: null,
      rejection_reason: null,
      accounting_reviewed_by: null,
      accounting_reviewed_at: null,
      accounting_note: null,
      wht_amount: 0,
      net_payable_amount: 2480.0,
      payment_date: null,
      payment_method: null,
      payment_reference: null,
      advance_due_date: null,
      items: [
        ['itm_s01_1', '2026-11-18', 'ค่าน้ำมันรถ', 'เติมน้ำมัน Gasohol 95 ปตท. บางนา-ตราด กม.28', 'PTT Station', 1, 1650, 1650, 1, 'INV-88291'],
        ['itm_s01_2', '2026-11-18', 'ค่าทางด่วน', 'ค่าผ่านทางมอเตอร์เวย์ขาไป-กลับ (M-Flow)', 'กรมทางหลวง', 2, 165, 330, 0, 'MF-20261118'],
        ['itm_s01_3', '2026-11-18', 'ค่าอาหารรับรอง', 'อาหารกลางวันร่วมกับทีมจัดซื้อลูกค้า', 'ครัวบ้านสวน อมตะ', 1, 500, 500, 1, 'RC-0441'],
      ],
    },
    {
      id: 'clm_seed_02',
      claim_no: 'EXP-202611-0002',
      user_id: 'usr_emp',
      title: 'เงินยืมล่วงหน้าออกบูธงาน Thailand Tech Expo 2026',
      expense_type: 'advance',
      category: 'เงินยืมทดรองจ่าย',
      cost_center: 'MKT-EVENT',
      description: 'สำรองจ่ายค่าขนส่งอุปกรณ์บูธ ค่าแรงพาร์ทไทม์ และค่าวัสดุหน้างาน ณ ไบเทค บางนา',
      incurred_date: '2026-11-26',
      total_amount: 15000.0,
      status: 'approved',
      submitted_at: '2026-11-15T10:30:00Z',
      approved_by: 'usr_mgr',
      approved_at: '2026-11-16T08:45:00Z',
      rejection_reason: null,
      accounting_reviewed_by: null,
      accounting_reviewed_at: null,
      accounting_note: null,
      wht_amount: 0,
      net_payable_amount: 15000.0,
      payment_date: null,
      payment_method: null,
      payment_reference: null,
      advance_due_date: '2026-12-05',
      items: [
        ['itm_s02_1', '2026-11-26', 'ค่าขนส่งอุปกรณ์', 'รถกระบะตู้ทึบขนส่งฉากและจอแสดงผลไป-กลับ', 'Lalamove TH', 1, 4500, 4500, 0, ''],
        ['itm_s02_2', '2026-11-26', 'ค่าแรงพาร์ทไทม์หน้างาน', 'ผู้ช่วยประจำบูธ 2 คน x 3 วัน', 'ทีมงานอีเวนต์', 6, 1250, 7500, 0, ''],
        ['itm_s02_3', '2026-11-26', 'ค่าอุปกรณ์สำรองหน้างาน', 'สายไฟปลั๊กพ่วง เทปกาว และของว่างทีมงาน', 'สำรองจ่ายหน้างาน', 1, 3000, 3000, 0, ''],
      ],
    },
    {
      id: 'clm_seed_03',
      claim_no: 'EXP-202611-0003',
      user_id: 'usr_emp2',
      title: 'ค่าซื้ออุปกรณ์สำนักงานและหมึกพิมพ์สีแผนกขาย',
      expense_type: 'general',
      category: 'วัสดุสำนักงานและอุปกรณ์',
      cost_center: 'BD-HQ',
      description: 'ซื้อหมึกพิมพ์เอกสารเสนอราคาและแฟ้มเอกสารสำหรับประชุมไตรมาส 4',
      incurred_date: '2026-11-12',
      total_amount: 3890.0,
      status: 'pending_payment',
      submitted_at: '2026-11-12T16:20:00Z',
      approved_by: 'usr_mgr',
      approved_at: '2026-11-13T09:10:00Z',
      rejection_reason: null,
      accounting_reviewed_by: 'usr_acc',
      accounting_reviewed_at: '2026-11-14T14:00:00Z',
      accounting_note: 'ตรวจสอบใบกำกับภาษีเต็มรูปครบถ้วน ตั้งรอบโอนวันศุกร์นี้',
      wht_amount: 0,
      net_payable_amount: 3890.0,
      payment_date: null,
      payment_method: 'bank_transfer',
      payment_reference: null,
      advance_due_date: null,
      items: [
        ['itm_s03_1', '2026-11-12', 'หมึกพิมพ์เลเซอร์', 'ตลับหมึก HP 215A สีดำและสีฟ้า', 'OfficeMate', 2, 1695, 3390, 1, 'OM-6911022'],
        ['itm_s03_2', '2026-11-12', 'เครื่องเขียน', 'แฟ้มนำเสนอปกแข็ง 10 เล่ม', 'OfficeMate', 10, 50, 500, 1, 'OM-6911022'],
      ],
    },
    {
      id: 'clm_seed_04',
      claim_no: 'EXP-202611-0004',
      user_id: 'usr_emp',
      title: 'ค่าเดินทางและที่พักตรวจสาขาเชียงใหม่ 2 วัน 1 คืน',
      expense_type: 'travel',
      category: 'ค่าเดินทางและที่พัก',
      cost_center: 'BD-NORTH',
      description: 'เข้าพบตัวแทนจำหน่ายภาคเหนือและอบรมการใช้งานระบบรุ่นใหม่',
      incurred_date: '2026-11-04',
      total_amount: 6420.0,
      status: 'paid',
      submitted_at: '2026-11-06T11:00:00Z',
      approved_by: 'usr_mgr',
      approved_at: '2026-11-06T15:20:00Z',
      rejection_reason: null,
      accounting_reviewed_by: 'usr_acc',
      accounting_reviewed_at: '2026-11-07T10:30:00Z',
      accounting_note: 'ใบเสร็จครบถ้วน โอนชำระเรียบร้อยแล้ว',
      wht_amount: 0,
      net_payable_amount: 6420.0,
      payment_date: '2026-11-08',
      payment_method: 'bank_transfer',
      payment_reference: 'DEMO-PAY-001',
      advance_due_date: null,
      items: [
        ['itm_s04_1', '2026-11-04', 'ตั๋วเครื่องบิน', 'ตั๋วเครื่องบินไป-กลับ ดอนเมือง-เชียงใหม่', 'Thai AirAsia', 1, 3820, 3820, 1, 'FD-902184'],
        ['itm_s04_2', '2026-11-04', 'ค่าที่พัก', 'ห้องพักมาตรฐาน 1 คืน รวมอาหารเช้า', 'Nimman Boutique Hotel', 1, 1850, 1850, 1, 'NBH-11048'],
        ['itm_s04_3', '2026-11-05', 'ค่าเดินทางในพื้นที่', 'Grab ไป-กลับสนามบินและบริษัทลูกค้า', 'Grab Thailand', 3, 250, 750, 0, 'GR-55401'],
      ],
    },
    {
      id: 'clm_seed_05',
      claim_no: 'EXP-202611-0005',
      user_id: 'usr_emp2',
      title: 'ค่าบริการซอฟต์แวร์เครื่องมือออกแบบและคลาวด์รายเดือน',
      expense_type: 'general',
      category: 'ซอฟต์แวร์และบริการออนไลน์',
      cost_center: 'IT-OPS',
      description: 'ชำระค่าบริการเครื่องมือจัดทำพรีเซนเทชันลูกค้าด้วยบัตรส่วนตัว',
      incurred_date: '2026-11-17',
      total_amount: 1490.0,
      status: 'pending_approval',
      submitted_at: '2026-11-20T08:40:00Z',
      approved_by: null,
      approved_at: null,
      rejection_reason: null,
      accounting_reviewed_by: null,
      accounting_reviewed_at: null,
      accounting_note: null,
      wht_amount: 0,
      net_payable_amount: 1490.0,
      payment_date: null,
      payment_method: null,
      payment_reference: null,
      advance_due_date: null,
      items: [
        ['itm_s05_1', '2026-11-17', 'ค่าสมาชิกซอฟต์แวร์', 'Figma Professional รายเดือน (2 ที่นั่ง)', 'Figma Inc.', 1, 1490, 1490, 0, 'FG-882019'],
      ],
    },
    {
      id: 'clm_seed_06',
      claim_no: 'EXP-202611-0006',
      user_id: 'usr_emp',
      title: 'ค่ารับรองลูกค้าและของที่ระลึกวันเปิดสาขาใหม่',
      expense_type: 'general',
      category: 'ค่ารับรองและสื่อประชาสัมพันธ์',
      cost_center: 'BD-HQ',
      description: 'กระเช้าแสดงความยินดีวันเปิดสำนักงานใหญ่ลูกค้ากลุ่มค้าปลีก',
      incurred_date: '2026-11-16',
      total_amount: 1850.0,
      status: 'revision_requested',
      submitted_at: '2026-11-16T17:10:00Z',
      approved_by: null,
      approved_at: null,
      rejection_reason: 'กรุณาแนบใบเสร็จรับเงินที่ระบุชื่อบริษัทผู้ซื้อเพิ่มเติม และระบุชื่อบริษัทลูกค้าในรายละเอียด',
      accounting_reviewed_by: null,
      accounting_reviewed_at: null,
      accounting_note: null,
      wht_amount: 0,
      net_payable_amount: 1850.0,
      payment_date: null,
      payment_method: null,
      payment_reference: null,
      advance_due_date: null,
      items: [
        ['itm_s06_1', '2026-11-16', 'ของที่ระลึก', 'กระเช้าดอกไม้และผลไม้พรีเมียม', 'Florist Studio BKK', 1, 1850, 1850, 0, ''],
      ],
    },
  ];

  for (const c of claims) {
    stmts.push(
      db
        .prepare(
          `INSERT OR IGNORE INTO expense_claims (
            id, claim_no, user_id, title, expense_type, category, cost_center, description,
            incurred_date, total_amount, status, submitted_at, approved_by, approved_at,
            rejection_reason, accounting_reviewed_by, accounting_reviewed_at, accounting_note,
            wht_amount, net_payable_amount, payment_date, payment_method, payment_reference,
            advance_due_date, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .bind(
          c.id,
          c.claim_no,
          c.user_id,
          c.title,
          c.expense_type,
          c.category,
          c.cost_center,
          c.description,
          c.incurred_date,
          c.total_amount,
          c.status,
          c.submitted_at,
          c.approved_by,
          c.approved_at,
          c.rejection_reason,
          c.accounting_reviewed_by,
          c.accounting_reviewed_at,
          c.accounting_note,
          c.wht_amount,
          c.net_payable_amount,
          c.payment_date,
          c.payment_method,
          c.payment_reference,
          c.advance_due_date,
          c.submitted_at ?? '2026-11-20T09:00:00Z',
          c.submitted_at ?? '2026-11-20T09:00:00Z'
        )
    );

    c.items.forEach((it, idx) => {
      stmts.push(
        db
          .prepare(
            `INSERT OR IGNORE INTO expense_items
             (id, claim_id, item_date, category, description, merchant, quantity, unit_price, amount, vat_included, receipt_no, sort_order)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .bind(it[0], c.id, it[1], it[2], it[3], it[4], it[5], it[6], it[7], it[8], it[9], idx)
      );
    });

    stmts.push(
      db
        .prepare(
          `INSERT OR IGNORE INTO audit_logs (id, claim_id, actor_id, action, from_status, to_status, note, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .bind(
          `aud_${c.id}_1`,
          c.id,
          c.user_id,
          'submit_claim',
          'draft',
          'pending_approval',
          'ส่งคำขอเบิกค่าใช้จ่ายเข้าสู่ระบบอนุมัติ',
          c.submitted_at ?? '2026-11-20T09:00:00Z'
        )
    );

    if (c.approved_by && c.approved_at) {
      stmts.push(
        db
          .prepare(
            `INSERT OR IGNORE INTO audit_logs (id, claim_id, actor_id, action, from_status, to_status, note, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .bind(
            `aud_${c.id}_2`,
            c.id,
            c.approved_by,
            'manager_approve',
            'pending_approval',
            'approved',
            'อนุมัติรายการเบิกตามงบประมาณฝ่าย',
            c.approved_at
          )
      );
    }

    if (c.status === 'revision_requested' && c.rejection_reason) {
      stmts.push(
        db
          .prepare(
            `INSERT OR IGNORE INTO audit_logs (id, claim_id, actor_id, action, from_status, to_status, note, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .bind(
            `aud_${c.id}_2`,
            c.id,
            'usr_mgr',
            'request_revision',
            'pending_approval',
            'revision_requested',
            c.rejection_reason,
            '2026-11-17T09:30:00Z'
          )
      );
    }

    if (c.accounting_reviewed_by && c.accounting_reviewed_at) {
      stmts.push(
        db
          .prepare(
            `INSERT OR IGNORE INTO audit_logs (id, claim_id, actor_id, action, from_status, to_status, note, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .bind(
            `aud_${c.id}_3`,
            c.id,
            c.accounting_reviewed_by,
            'accounting_queue_payment',
            'approved',
            'pending_payment',
            c.accounting_note ?? 'ตรวจสอบเอกสารเรียบร้อย ส่งเข้ารอบจ่ายเงิน',
            c.accounting_reviewed_at
          )
      );
    }

    if (c.status === 'paid' && c.payment_date) {
      stmts.push(
        db
          .prepare(
            `INSERT OR IGNORE INTO audit_logs (id, claim_id, actor_id, action, from_status, to_status, note, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .bind(
            `aud_${c.id}_4`,
            c.id,
            'usr_acc',
            'record_payment',
            'pending_payment',
            'paid',
            `บันทึกการจ่ายเงิน เลขที่อ้างอิง ${c.payment_reference ?? '-'}`,
            `${c.payment_date}T15:00:00Z`
          )
      );
    }
  }

  return stmts;
}
