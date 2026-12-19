import { getPool } from "@/db";

let ensured: Promise<void> | null = null;

/**
 * Idempotently creates the residents, bookings, email_notifications, and email_settings tables.
 */
export function ensureSchema(): Promise<void> {
  if (!ensured) {
    ensured = (async () => {
      const client = await getPool().connect();
      try {
        await client.query(`
          CREATE TABLE IF NOT EXISTS residents (
            id SERIAL PRIMARY KEY,
            full_name VARCHAR(120) NOT NULL,
            phone VARCHAR(40) NOT NULL,
            email VARCHAR(160) NOT NULL,
            location VARCHAR(160) NOT NULL,
            house_no VARCHAR(80) NOT NULL DEFAULT '',
            password_hash VARCHAR(240) NOT NULL,
            status VARCHAR(20) NOT NULL DEFAULT 'PENDING',
            approval_email_key UUID,
            created_at TIMESTAMPTZ NOT NULL DEFAULT now()
          )
        `);
        await client.query(
          `CREATE UNIQUE INDEX IF NOT EXISTS residents_email_uidx ON residents (LOWER(email))`,
        );

        await client.query(`
          CREATE TABLE IF NOT EXISTS bookings (
            id SERIAL PRIMARY KEY,
            resident_id INTEGER DEFAULT 0,
            full_name VARCHAR(120) NOT NULL,
            email VARCHAR(160) NOT NULL DEFAULT '',
            phone VARCHAR(40) NOT NULL DEFAULT '',
            address VARCHAR(240) NOT NULL,
            house_no VARCHAR(80) NOT NULL DEFAULT '',
            court VARCHAR(40) NOT NULL,
            date VARCHAR(10) NOT NULL,
            slot VARCHAR(40) NOT NULL,
            verified BOOLEAN NOT NULL DEFAULT TRUE,
            created_at TIMESTAMPTZ NOT NULL DEFAULT now()
          )
        `);
        await client.query(
          `ALTER TABLE bookings ADD COLUMN IF NOT EXISTS resident_id INTEGER DEFAULT 0`,
        );
        await client.query(
          `ALTER TABLE bookings ADD COLUMN IF NOT EXISTS email VARCHAR(160) NOT NULL DEFAULT ''`,
        );
        await client.query(
          `ALTER TABLE bookings ADD COLUMN IF NOT EXISTS phone VARCHAR(40) NOT NULL DEFAULT ''`,
        );
        await client.query(
          `ALTER TABLE bookings ADD COLUMN IF NOT EXISTS house_no VARCHAR(80) NOT NULL DEFAULT ''`,
        );
        await client.query(
          `ALTER TABLE bookings ALTER COLUMN slot TYPE VARCHAR(40)`,
        );
        await client.query(
          `ALTER TABLE bookings ALTER COLUMN verified SET DEFAULT TRUE`,
        );
        await client.query(
          `CREATE UNIQUE INDEX IF NOT EXISTS bookings_court_date_slot_uidx ON bookings (court, date, slot)`,
        );

        await client.query(`
          CREATE TABLE IF NOT EXISTS email_notifications (
            id SERIAL PRIMARY KEY,
            recipient_email VARCHAR(160) NOT NULL,
            recipient_name VARCHAR(120) NOT NULL,
            subject VARCHAR(200) NOT NULL,
            body TEXT NOT NULL,
            type VARCHAR(40) NOT NULL DEFAULT 'REGISTRATION',
            delivery_status VARCHAR(120) NOT NULL DEFAULT 'SENT',
            preview_url TEXT NOT NULL DEFAULT '',
            created_at TIMESTAMPTZ NOT NULL DEFAULT now()
          )
        `);
        await client.query(
          `ALTER TABLE email_notifications ADD COLUMN IF NOT EXISTS delivery_status VARCHAR(120) NOT NULL DEFAULT 'SENT'`,
        );
        await client.query(
          `ALTER TABLE email_notifications ADD COLUMN IF NOT EXISTS preview_url TEXT NOT NULL DEFAULT ''`,
        );

        await client.query(`
          CREATE TABLE IF NOT EXISTS email_settings (
            id SERIAL PRIMARY KEY,
            provider VARCHAR(40) NOT NULL DEFAULT 'smtp',
            smtp_host VARCHAR(160) NOT NULL DEFAULT 'smtp.gmail.com',
            smtp_port VARCHAR(10) NOT NULL DEFAULT '465',
            smtp_user VARCHAR(160) NOT NULL DEFAULT '',
            smtp_pass VARCHAR(240) NOT NULL DEFAULT '',
            from_email VARCHAR(160) NOT NULL DEFAULT '',
            from_name VARCHAR(120) NOT NULL DEFAULT 'JBN Padel Court',
            resend_api_key VARCHAR(240) NOT NULL DEFAULT '',
            updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
          )
        `);
      } finally {
        client.release();
      }
    })();

    ensured.catch(() => {
      ensured = null;
    });
  }
  return ensured;
}
