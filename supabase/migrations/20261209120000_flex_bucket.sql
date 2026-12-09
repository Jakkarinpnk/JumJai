-- ที่เก็บรูปประกอบการ์ด Flex ใน LINE (ตราอุ้งเท้า โลโก้)
-- สาธารณะแบบอ่านอย่างเดียว: LINE ต้องดึงรูปจากลิงก์ https ได้โดยไม่ต้องล็อกอิน
-- ไม่มี policy เขียน จึงเขียนได้เฉพาะ service role ห้ามเก็บข้อมูลส่วนตัวใน bucket นี้
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('flex', 'flex', true, 1048576, array['image/png'])
on conflict (id) do nothing;
