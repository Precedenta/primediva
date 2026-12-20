import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_articles_layout_mode" AS ENUM('standard', 'custom');
  CREATE TYPE "public"."enum__articles_v_version_layout_mode" AS ENUM('standard', 'custom');
  ALTER TABLE "articles" ADD COLUMN "layout_mode" "enum_articles_layout_mode" DEFAULT 'standard';
  ALTER TABLE "articles" ADD COLUMN "custom_layout_html" varchar;
  ALTER TABLE "articles" ADD COLUMN "custom_layout_css" varchar;
  ALTER TABLE "_articles_v" ADD COLUMN "version_layout_mode" "enum__articles_v_version_layout_mode" DEFAULT 'standard';
  ALTER TABLE "_articles_v" ADD COLUMN "version_custom_layout_html" varchar;
  ALTER TABLE "_articles_v" ADD COLUMN "version_custom_layout_css" varchar;`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "articles" DROP COLUMN "layout_mode";
  ALTER TABLE "articles" DROP COLUMN "custom_layout_html";
  ALTER TABLE "articles" DROP COLUMN "custom_layout_css";
  ALTER TABLE "_articles_v" DROP COLUMN "version_layout_mode";
  ALTER TABLE "_articles_v" DROP COLUMN "version_custom_layout_html";
  ALTER TABLE "_articles_v" DROP COLUMN "version_custom_layout_css";
  DROP TYPE "public"."enum_articles_layout_mode";
  DROP TYPE "public"."enum__articles_v_version_layout_mode";`)
}
