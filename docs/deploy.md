# ติดตั้ง ClearSlip บน Cloudflare

## ติดตั้งด้วยคำสั่งเดียว

ใช้บัญชี Cloudflare ของคุณได้เลยโดยไม่ต้อง Fork, clone หรือสมัคร GitHub ตัวติดตั้งดาวน์โหลดซอร์สจาก GitHub สาธารณะให้เอง

1. เปิด Terminal บน macOS 13.5 ขึ้นไป หรือ PowerShell บน Windows 10/11 แบบ 64 บิต แล้ววางคำสั่งจาก [หน้า README](../README.md#ติดตั้งบน-cloudflare-ด้วยคำสั่งเดียว)
2. เลือก `1` สำหรับ Demo หรือ `2` สำหรับ Production กด Enter เพื่อเลือก Production
3. หากยังไม่ได้ล็อกอิน Wrangler จะแสดงลิงก์และรหัสยืนยัน เปิดลิงก์ ตรวจรหัส แล้วอนุญาตบน Cloudflare ตัวติดตั้งจะทำต่อในเทอร์มินัลหลังได้รับสิทธิ์ [Cloudflare OAuth สำหรับตัวติดตั้ง](https://developers.cloudflare.com/workers/wrangler/commands/general/#use-wrangler-login-without-a-local-callback-server)
4. เลือกบัญชี Cloudflare กรอกอีเมลผู้ดูแล ClearSlip ตรวจชื่อทรัพยากร แล้วพิมพ์ `y` เพื่อยืนยัน
5. บันทึกรหัสผ่านที่แสดงไว้ในตัวจัดการรหัสผ่าน เมื่อเห็นข้อความ **ติดตั้งสำเร็จ** ให้นำ URL และบัญชีที่แสดงไปใช้งาน

| โหมด | สิ่งที่สร้างให้ |
| --- | --- |
| **Demo** | ใบเบิกและประวัติสมมติ พร้อมบัญชีพนักงาน หัวหน้า ฝ่ายบัญชี และผู้ดูแลที่มีรหัสสุ่มเฉพาะบัญชี ทดลองสร้างใบเบิก อนุมัติ บันทึกจ่าย และส่งออก Excel ได้ |
| **Production** | บัญชีผู้ดูแลตามอีเมลที่กรอก และฐานข้อมูลที่ยังไม่มีใบเบิก ให้เพิ่มผู้ใช้และสายอนุมัติใน **จัดการข้อมูลหลัก** ก่อนเริ่มรับใบเบิกจริง |

ติดตั้งทั้งสองโหมดในบัญชีเดียวกันได้โดยรันคำสั่งเดิมแล้วเลือกอีกโหมด แต่ละโหมดใช้ Worker, D1 และ R2 แยกกัน โหมด Demo ของตัวติดตั้งเปิดให้บัญชีที่สร้างขึ้นแก้ข้อมูลได้ จึงเหมาะกับการทดลองภายในทีม หากต้องการเดโมสาธารณะแบบอ่านอย่างเดียว ให้ดู [วิธีโฮสต์เดโมสาธารณะ](#โฮสต์เดโมสาธารณะของตัวเอง)

R2 ใช้เก็บไฟล์แนบแบบส่วนตัว ทั้งสองโหมดปิด OCR และ Web Push ตั้งแต่ต้น ค่าใช้จ่ายของ Workers, D1 และ R2 ขึ้นกับแผนและโควตาที่เหลือของบัญชี [รายละเอียดค่าใช้จ่าย](costs.md)

| ถ้าเจอปัญหา | วิธีดำเนินการ |
| --- | --- |
| Cloudflare แจ้งว่า R2 ยังไม่พร้อมใช้ | เปิด R2 ใน Cloudflare Dashboard ของบัญชีที่เลือก ตรวจเงื่อนไขเรียกเก็บเงิน แล้วรันคำสั่งเดิม |
| มีข้อผิดพลาดเกี่ยวกับ `workers.dev` | ตั้งค่า subdomain ใน Workers & Pages ของบัญชี แล้วรันคำสั่งเดิม |
| การติดตั้งหยุดกลางทาง | รันคำสั่งเดิมและเลือกโหมดเดิม ตัวติดตั้งใช้ทรัพยากรที่สร้างไว้แล้ว โฟลเดอร์ใต้โฟลเดอร์ผู้ใช้คือ `ClearSlip-Cloudflare` สำหรับ Production และ `ClearSlip-Cloudflare-Demo` สำหรับ Demo หากสร้างบัญชีแล้ว ให้ใช้รหัสผ่านจากรอบก่อน |
| ต้องการตรวจหรือ deploy โค้ดของตัวเองต่อ | โฟลเดอร์ของโหมดที่เลือกมีซอร์สโค้ด ให้ใช้ `wrangler.install.jsonc` ผ่าน `--config wrangler.install.jsonc` กับคำสั่ง Wrangler ที่ต้องใช้การตั้งค่าของไซต์นี้ |

## ตั้งค่าทรัพยากรเอง

ใช้ขั้นตอนนี้เมื่อคุณต้องการกำหนดชื่อ Worker, D1 หรือ R2 เอง ดาวน์โหลด [ซอร์สโค้ด ZIP](https://github.com/itchampclub/ClearSlip/archive/refs/heads/main.zip) แล้วแตกไฟล์ เปิดเทอร์มินัลในโฟลเดอร์ที่มี `package.json` แล้วรัน `npm ci` หากคุณมี Fork อยู่แล้ว ก็ใช้ซอร์สจาก Fork นั้นได้

1. เชื่อม Wrangler เข้ากับบัญชี Cloudflare แล้วสร้าง D1 กับ R2 โดยใช้ชื่ออื่นได้หากมีชื่อนี้อยู่แล้ว

   ```sh
   npx wrangler login
   npx wrangler d1 create clearslip-db
   npx wrangler r2 bucket create clearslip-receipts
   ```

2. ใน `wrangler.jsonc` ตั้ง `name` เป็นชื่อ Worker ที่คุณเลือก ใส่ `database_id` ที่ได้จาก D1 และปรับชื่อฐานข้อมูลหรือบักเก็ตให้ตรงกับที่สร้าง คงชื่อ binding `DB` และ `RECEIPTS` ไว้ ปล่อยให้บักเก็ต R2 เป็นแบบ private
3. ตั้ง `BOOTSTRAP_ADMIN_EMAIL` ใต้ `vars` เป็นอีเมลผู้ดูแลของคุณ ใช้ `APP_MODE=self-hosted` และคง `OCR_ENABLED=false` ไว้ถ้ายังไม่ต้องการใช้งาน OCR
4. สร้างตารางและ deploy

   ```sh
   npx wrangler d1 migrations apply DB --remote
   npm run deploy
   npx wrangler secret put BOOTSTRAP_ADMIN_PASSWORD
   ```

5. เมื่อ Wrangler ถาม ให้ใส่รหัสสุ่มยาว 16–128 ตัวอักษร เปิด URL ที่ Wrangler แสดง แล้วล็อกอินด้วยอีเมลและรหัสนี้ การล็อกอินครั้งแรกจะสร้างผู้ดูแลเมื่อฐานข้อมูลยังไม่มีผู้ใช้
6. เมื่อเข้าระบบได้แล้ว ให้ลบ secret สำหรับตั้งค่า และจัดการผู้ใช้ผ่านหน้า **จัดการข้อมูลหลัก**

   ```sh
   npx wrangler secret delete BOOTSTRAP_ADMIN_PASSWORD
   ```

ตรวจสถานะที่ `/api/health` ควรได้ `ok: true` และ `mode: "self-hosted"` ก่อนใช้งานจริง ให้ตั้งสิทธิ์กับสายอนุมัติ และวางรอบสำรองข้อมูล D1 และ R2 ตามระยะเก็บเอกสารขององค์กร

## เปิด OCR และ Web Push เฉพาะเมื่อต้องการ

- **OCR** เพิ่ม `"ai": { "binding": "AI" }` ที่ระดับบนสุดของ `wrangler.jsonc` ตั้ง `OCR_ENABLED` เป็น `"true"` แล้ว deploy อีกครั้ง รูปที่ส่งอ่านจะถูกส่งไปยัง Workers AI รองรับ JPG, PNG และ WebP ขนาดไม่เกิน 6 MB ต่อไฟล์ ระบบจำกัด 25 คำขอต่อบัญชีใน 15 นาที และอาจเรียกโมเดลสำรองหากโมเดลหลักไม่มีผลลัพธ์ที่ใช้ได้
- **Web Push** สร้างคู่กุญแจ VAPID แบบ P-256 ตั้ง `VAPID_SUBJECT` (เช่น `mailto:` ตามด้วยอีเมลผู้ดูแล) และ `VAPID_PUBLIC_KEY` (public key แบบ base64url) ใน `vars` แล้วตั้ง `VAPID_PRIVATE_JWK` เป็น Wrangler secret เก็บ private key เป็น JWK แบบ JSON บรรทัดเดียว ระบบรองรับปลายทาง Web Push ของ Google, Mozilla, Apple และ Windows ที่อยู่ในรายการอนุญาต

## โฮสต์เดโมสาธารณะของตัวเอง

ใช้ฐานข้อมูลเฉพาะเดโมที่ว่างและห้ามนำเข้าข้อมูลจริง คัดลอก `wrangler.demo.example.jsonc` เป็น `wrangler.demo.local.jsonc` กำหนดชื่อ Worker และรหัส D1 ของเดโม และตั้งเลข namespace ของ Rate Limiting ให้ไม่ซ้ำภายในบัญชี Cloudflare จากนั้นรัน

```sh
npm run build
npx wrangler d1 migrations apply DB --remote --config wrangler.demo.local.jsonc
npx wrangler deploy --config wrangler.demo.local.jsonc
```

ดู `/api/health` ให้ได้ `mode: "public-demo"` ชุดข้อมูลตัวอย่างจะถูกสร้างเมื่อเปิดหน้าที่เรียก API เข้าสู่ระบบ เดโมใช้บัญชีร่วมกันที่เปิดเผยรหัสผ่านและจำกัดการเข้าถึงเป็นแบบอ่านอย่างเดียว โดยฟอร์มที่เปิดให้ลองกรอกจะไม่ส่งข้อมูลขึ้นเซิร์ฟเวอร์

Cloudflare จำกัดประมาณ 90 คำขอ API ต่อนาทีต่อ IP และ 6 คำขอล็อกอินต่อนาทีต่อ IP ในแต่ละจุดให้บริการ เมื่อเกินกำหนด API ตอบ `429` พร้อม `Retry-After` อีกชั้นคือโควตาล็อกอินรวม 500 ครั้งต่อหน้าต่าง 24 ชั่วโมงใน D1 เซสชันหมดอายุหลัง 15 นาที เดโมไม่มี binding สำหรับ Workers AI หรือ R2 และบล็อก API แก้ข้อมูล อัปโหลด OCR และส่ง Push เดโมยังใช้คำขอ Workers และอ่านฐานข้อมูล D1 ตามการเข้าชม [เอกสาร Cloudflare Rate Limiting](https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/)
