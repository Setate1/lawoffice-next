// DEMO DATA ONLY. Never run this against the office database.
//
// It recreates the fixtures the .NET build used for its self-test: three staff
// accounts with known passwords (adel/owner123, karim/lawyer123, sara/secret123),
// six clients, six cases, seven hearings, five events and their computed
// deadlines, and four documents with two versions of one of them.
//
// It exists so the interface can be seen with real records in it, and so the
// deadline arithmetic and the append-only versioning can be checked end to end.
//   npm run db:seed-demo
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { Client } from "pg";

import { connectionConfig, loadEnv } from "./env.mjs";
import { makePassword } from "./password.mjs";

loadEnv();

const people = [
  { username: "adel", fullName: "عادل منصور", role: "owner", password: "owner123" },
  { username: "karim", fullName: "كريم فهمي", role: "lawyer", password: "lawyer123" },
  { username: "sara", fullName: "سارة نبيل", role: "secretary", password: "secret123" },
];

const clients = [
  {
    name: "نور السيد",
    kind: "person",
    phone: "0100 111 2233",
    email: "nour.elsayed@example.com",
    address: "12 شارع المرغني، مصر الجديدة، القاهرة",
  },
  {
    name: "القاهرة للغزل والنسيج",
    kind: "company",
    phone: "02 2345 6789",
    email: "legal@cairotextile.example",
    address: "8 المنطقة الصناعية، مدينة 6 أكتوبر",
  },
  {
    name: "هدى عبد الرحمن",
    kind: "person",
    phone: "0111 445 6677",
    email: "hoda.ar@example.com",
    address: "44 شارع جامعة الدول، المهندسين، الجيزة",
  },
  {
    name: "شركة الدلتا للأغذية",
    kind: "company",
    phone: "03 487 1122",
    email: "contracts@deltafoods.example",
    address: "19 طريق الكورنيش، الإسكندرية",
  },
  {
    name: "يوسف كمال",
    kind: "person",
    phone: "0122 908 7766",
    email: "y.kamal@example.com",
    address: "3 شارع النصر، مدينة نصر، القاهرة",
  },
  {
    name: "النيل للخدمات اللوجستية",
    kind: "company",
    phone: "02 2778 9900",
    email: "legal@nilelogistics.example",
    address: "60 شارع بورسعيد، القاهرة",
  },
];

const cases = [
  {
    caseNo: "2026/1143",
    title: "الإخلال بعقد توريد",
    client: "القاهرة للغزل والنسيج",
    court: "المحكمة الاقتصادية بالقاهرة",
    kind: "commercial",
    status: "open",
    openedDays: -92,
    lawyers: ["karim"],
  },
  {
    caseNo: "2026/0891",
    title: "المطالبة بالإيجار والإخلاء",
    client: "نور السيد",
    court: "محكمة الجيزة الابتدائية",
    kind: "civil",
    status: "open",
    openedDays: -196,
    lawyers: ["adel", "karim"],
  },
  {
    caseNo: "2026/1327",
    title: "دعوى فصل تعسفي",
    client: "هدى عبد الرحمن",
    court: "محكمة القاهرة العمالية",
    kind: "labour",
    status: "open",
    openedDays: -41,
    lawyers: ["karim"],
  },
  {
    caseNo: "2026/0455",
    title: "شيك مرتد",
    client: "شركة الدلتا للأغذية",
    court: "المحكمة الاقتصادية بالقاهرة",
    kind: "commercial",
    status: "won",
    openedDays: -262,
    lawyers: ["adel"],
  },
  {
    caseNo: "2026/1502",
    title: "نزاع على حدود قطعة أرض",
    client: "يوسف كمال",
    court: "محكمة مصر الجديدة الجزئية",
    kind: "civil",
    status: "open",
    openedDays: -13,
    lawyers: ["adel"],
  },
  {
    caseNo: "2026/0770",
    title: "مسؤولية الناقل عن تلف البضاعة",
    client: "النيل للخدمات اللوجستية",
    court: "محكمة الإسكندرية التجارية",
    kind: "commercial",
    status: "on_hold",
    openedDays: -211,
    lawyers: ["karim"],
  },
];

const hearings = [
  { caseNo: "2026/0891", dayOffset: 2, time: "09:30", court: "محكمة الجيزة الابتدائية", room: "12", lawyer: "karim", purpose: "الجلسة الأولى" },
  { caseNo: "2026/1143", dayOffset: 3, time: "10:00", court: "المحكمة الاقتصادية بالقاهرة", room: "4", lawyer: "karim", purpose: "نظر الدعوى" },
  { caseNo: "2026/1502", dayOffset: 6, time: "11:30", court: "محكمة مصر الجديدة الجزئية", room: "3", lawyer: "adel", purpose: "تقرير المعاينة" },
  { caseNo: "2026/1327", dayOffset: 8, time: "11:00", court: "محكمة القاهرة العمالية", room: "7", lawyer: "karim", purpose: "سماع الشهود" },
  { caseNo: "2026/0770", dayOffset: 11, time: "10:30", court: "محكمة الإسكندرية التجارية", room: "2", lawyer: "karim", purpose: "تقرير الخبير" },
  { caseNo: "2026/0455", dayOffset: -18, time: "12:00", court: "المحكمة الاقتصادية بالقاهرة", room: "4", lawyer: "adel", purpose: "جلسة النطق بالحكم" },
  { caseNo: "2026/1143", dayOffset: -25, time: "10:00", court: "المحكمة الاقتصادية بالقاهرة", room: "4", lawyer: "karim", purpose: "جلسة النطق بالحكم" },
];

const events = [
  { caseNo: "2026/1143", kind: "judgment", dayOffset: -25, title: "صدور الحكم الابتدائي", notes: "قضت المحكمة لصالح المدعى عليه بشأن الشرط الجزائي." },
  { caseNo: "2026/1327", kind: "notification", dayOffset: -6, title: "إعلان الحكم الغيابي", notes: "سُلّم الإعلان للعميل على عنوانه المسجل." },
  { caseNo: "2026/0891", kind: "notification", dayOffset: -12, title: "أمرت المحكمة بإيداع عقد الإيجار", notes: "أصل العقد مع إيصالين." },
  { caseNo: "2026/0455", kind: "filing", dayOffset: -4, title: "قيد الدعوى", notes: "إيصال الرسوم قيد الاستلام." },
  { caseNo: "2026/0770", kind: "judgment", dayOffset: -70, title: "صدور الحكم الابتدائي", notes: "انقضى ميعاد الاستئناف." },
];

const baseText =
  "صحيفة دعوى\n\nأمام المحكمة الاقتصادية بالقاهرة\n\n" +
  "تطالب المدعية، القاهرة للغزل والنسيج، بإلزام المدعى عليه بأداء مبلغ 1,850,000 جنيه " +
  "مقابل بضاعة تم توريدها وقبولها ولم يُسدَّد ثمنها بموجب العقد CT-2025-88 المؤرخ 14 مارس 2025.\n\n" +
  "1. حدد العقد السعر بـ 37 جنيهًا للمتر عن 50,000 متر.\n" +
  "2. تمت التسليمات في 2 يونيو 2025 وقُبلت دون اعتراض.\n" +
  "3. لم يُسدَّد أي مبلغ حتى تاريخه.\n\n";

const documents = [
  {
    caseNo: "2026/1143",
    title: "صحيفة الدعوى",
    body: baseText + "ولذلك تطلب المدعية الحكم بالسداد مع الفوائد من تاريخ الاستحقاق.",
    note: "النسخة الأولى المقدمة إلى المحكمة.",
  },
  {
    caseNo: "2026/1143",
    title: "صحيفة الدعوى",
    body:
      baseText +
      "ولذلك تطلب المدعية الحكم بالسداد مع فائدة 5% من تاريخ الاستحقاق، " +
      "مع حفظ حقها في المطالبة بالشرط الجزائي في دعوى مستقلة.",
    note: "إضافة نسبة الفائدة وحفظ الحق في الشرط الجزائي.",
  },
  {
    caseNo: "2026/1143",
    title: "عقد التوريد CT-2025-88 (مستخرج)",
    body:
      "عقد التوريد CT-2025-88\n\nالبند 4 - الثمن: 37 جنيهًا للمتر، يُسدَّد خلال 30 يومًا من كل تسليم.\n" +
      "البند 9 - الجزاء: 2% من قيمة العقد عن كل أسبوع تأخير بحد أقصى 10%.\n" +
      "البند 12 - المنازعات: يختص القضاء الاقتصادي بالقاهرة دون غيره.",
    note: "مستخرج مودع كحافظة مستندات رقم 3.",
  },
  {
    caseNo: "2026/0891",
    title: "عقد الإيجار",
    body:
      "عقد إيجار\n\nالعين المؤجرة: 12 شارع المرغني، مصر الجديدة.\nالمدة: من 1 يناير 2024 إلى 31 ديسمبر 2026.\n" +
      "الأجرة: 14,000 جنيه شهريًا تُسدَّد في أول كل شهر.",
    note: "صورة مودعة بأمر القاضي.",
  },
  {
    caseNo: "2026/1327",
    title: "عقد العمل",
    body:
      "عقد عمل\n\nالوظيفة: محاسب. تاريخ المباشرة: 3 فبراير 2023.\nفترة الاختبار: ثلاثة أشهر. مدة الإخطار: شهران.",
    note: "صورة من ملف العميل.",
  },
  {
    caseNo: "2026/0455",
    title: "الشيك ومذكرة الإرجاع",
    body:
      "مذكرة إرجاع من البنك\n\nالشيك رقم 4471203 المسحوب على بنك القاهرة التجاري بمبلغ 320,000 جنيه.\n" +
      "سبب الإرجاع: عدم كفاية الرصيد.",
    note: "الأصل محفوظ في خزينة المكتب.",
  },
];

function dateString(offsetDays) {
  const now = new Date();
  const cairo = new Date(now.toLocaleString("en-US", { timeZone: "Africa/Cairo" }));
  const day = new Date(cairo.getFullYear(), cairo.getMonth(), cairo.getDate());
  day.setDate(day.getDate() + offsetDays);
  const pad = (n) => String(n).padStart(2, "0");
  return `${day.getFullYear()}-${pad(day.getMonth() + 1)}-${pad(day.getDate())}`;
}

const client = new Client(connectionConfig());

try {
  await client.connect();

  const existing = await client.query("SELECT COUNT(*)::int AS n FROM cases");
  if (existing.rows[0].n > 0) {
    console.log("Cases already exist; demo data not inserted. Apply the schema first for a clean run.");
    process.exit(0);
  }

  const ruleCount = await client.query("SELECT COUNT(*)::int AS n FROM deadline_rules");
  if (ruleCount.rows[0].n === 0) {
    const data = JSON.parse(readFileSync(resolve(process.cwd(), "db/seed-data.json"), "utf8"));
    for (const rule of data.rules) {
      await client.query(
        `INSERT INTO deadline_rules (code, description, trigger_type, days, unit)
         VALUES ($1, $2, $3::clock_event, $4, $5::rule_unit) ON CONFLICT (code) DO NOTHING`,
        [rule.code, rule.description, rule.trigger, rule.days, rule.unit],
      );
    }
  }

  const userIds = {};
  for (const person of people) {
    const found = await client.query("SELECT id FROM users WHERE username = $1", [person.username]);
    if (found.rows.length > 0) {
      userIds[person.username] = found.rows[0].id;
      continue;
    }
    const inserted = await client.query(
      `INSERT INTO users (username, full_name, role, password_hash)
       VALUES ($1, $2, $3::user_role, $4) RETURNING id`,
      [person.username, person.fullName, person.role, makePassword(person.password)],
    );
    userIds[person.username] = inserted.rows[0].id;
  }

  const clientIds = {};
  for (const row of clients) {
    const found = await client.query("SELECT id FROM clients WHERE name = $1", [row.name]);
    if (found.rows.length > 0) {
      clientIds[row.name] = found.rows[0].id;
      continue;
    }
    const inserted = await client.query(
      `INSERT INTO clients (name, kind, phone, email, address)
       VALUES ($1, $2::client_kind, $3, $4, $5) RETURNING id`,
      [row.name, row.kind, row.phone, row.email, row.address],
    );
    clientIds[row.name] = inserted.rows[0].id;
  }

  const caseIds = {};
  for (const row of cases) {
    const inserted = await client.query(
      `INSERT INTO cases (case_no, title, client_id, court, case_type, status, opened_on, created_by)
       VALUES ($1, $2, $3, $4, $5::case_type, $6::case_status, $7::date, $8) RETURNING id`,
      [
        row.caseNo,
        row.title,
        clientIds[row.client],
        row.court,
        row.kind,
        row.status,
        dateString(row.openedDays),
        userIds.adel,
      ],
    );
    caseIds[row.caseNo] = inserted.rows[0].id;
    for (const lawyer of row.lawyers) {
      await client.query(
        "INSERT INTO case_lawyers (case_id, user_id, role_on_case) VALUES ($1, $2, 'lead')",
        [inserted.rows[0].id, userIds[lawyer]],
      );
    }
  }

  for (const row of hearings) {
    await client.query(
      `INSERT INTO hearings (case_id, starts_at, duration_min, court, room, lead_lawyer_id, purpose, created_by)
       VALUES ($1, $2::timestamp, 60, $3, $4, $5, $6, $7)`,
      [
        caseIds[row.caseNo],
        `${dateString(row.dayOffset)} ${row.time}:00`,
        row.court,
        row.room,
        userIds[row.lawyer],
        row.purpose,
        userIds.sara,
      ],
    );
  }

  for (const row of events) {
    const actor = row.caseNo === "2026/0455" ? userIds.adel : userIds.karim;
    const basis = dateString(row.dayOffset);
    const inserted = await client.query(
      `INSERT INTO case_events (case_id, event_type, event_date, title, notes, created_by)
       VALUES ($1, $2::clock_event, $3::date, $4, $5, $6) RETURNING id`,
      [caseIds[row.caseNo], row.kind, basis, row.title, row.notes, actor],
    );
    // The database computes every due date, exactly as the app does.
    await client.query(
      `INSERT INTO deadlines (case_id, rule_id, source_event_id, basis_date, due_date, computed_days, status)
       SELECT $1::int, r.id, $2::int, $3::date,
              CASE r.unit WHEN 'weeks' THEN ($3::date + (r.days * 7)) ELSE ($3::date + r.days) END,
              CASE r.unit WHEN 'weeks' THEN r.days * 7 ELSE r.days END,
              'open'
         FROM deadline_rules r
        WHERE r.trigger_type = $4::clock_event`,
      [caseIds[row.caseNo], inserted.rows[0].id, basis, row.kind],
    );
  }

  const documentIds = new Map();
  for (const row of documents) {
    const key = `${row.caseNo}|${row.title}`;
    let documentId = documentIds.get(key);
    if (!documentId) {
      const inserted = await client.query(
        "INSERT INTO documents (case_id, title, created_by) VALUES ($1, $2, $3) RETURNING id",
        [caseIds[row.caseNo], row.title, userIds.karim],
      );
      documentId = inserted.rows[0].id;
      documentIds.set(key, documentId);
    }
    const last = await client.query(
      "SELECT COALESCE(MAX(version_no), 0)::int AS n FROM document_versions WHERE document_id = $1",
      [documentId],
    );
    const next = last.rows[0].n + 1;
    const digest = (await import("node:crypto"))
      .createHash("sha256")
      .update(row.body, "utf8")
      .digest("hex");
    await client.query(
      `INSERT INTO document_versions (document_id, version_no, body, note, sha256, created_by)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [documentId, next, row.body, row.note, digest, userIds.karim],
    );
  }

  await client.query(
    `INSERT INTO audit_log (user_id, username, action, entity, entity_id, detail, ip)
     VALUES ($1, 'adel', 'LOGIN', 'user', $1, 'signed in', '127.0.0.1')`,
    [userIds.adel],
  );
  await client.query(
    `INSERT INTO audit_log (user_id, username, action, entity, entity_id, detail, ip)
     VALUES ($1, 'sara', 'VIEW_CASE', 'case', $2, '2026/0891', '127.0.0.1')`,
    [userIds.sara, caseIds["2026/0891"]],
  );

  const counts = await client.query(
    `SELECT (SELECT COUNT(*) FROM users)::int AS users,
            (SELECT COUNT(*) FROM clients)::int AS clients,
            (SELECT COUNT(*) FROM cases)::int AS cases,
            (SELECT COUNT(*) FROM hearings)::int AS hearings,
            (SELECT COUNT(*) FROM deadlines)::int AS deadlines,
            (SELECT COUNT(*) FROM documents)::int AS documents,
            (SELECT COUNT(*) FROM document_versions)::int AS versions`,
  );
  console.log("Demo data inserted:", counts.rows[0]);
  console.log("Sign in as karim / lawyer123 (lawyer), sara / secret123 (secretary) or adel / owner123 (owner).");
} catch (error) {
  console.error("Demo seed failed:", error.message);
  process.exitCode = 1;
} finally {
  await client.end();
}
