import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TABLE "connector_sessions" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"user_id" integer,
  	"client_name" varchar,
  	"client_id" integer,
  	"last_used_at" timestamp(3) with time zone,
  	"code_hash" varchar,
  	"code_expires_at" timestamp(3) with time zone,
  	"code_challenge" varchar,
  	"redirect_uri" varchar,
  	"resource" varchar,
  	"scope" varchar,
  	"access_hash" varchar,
  	"access_expires_at" timestamp(3) with time zone,
  	"refresh_hash" varchar,
  	"refresh_expires_at" timestamp(3) with time zone,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "connector_clients" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"client_id" varchar NOT NULL,
  	"name" varchar,
  	"redirect_uris" jsonb NOT NULL,
  	"secret_hash" varchar,
  	"last_used_at" timestamp(3) with time zone,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  ALTER TABLE "articles" ADD COLUMN "deleted_at" timestamp(3) with time zone;
  ALTER TABLE "_articles_v" ADD COLUMN "version_deleted_at" timestamp(3) with time zone;
  ALTER TABLE "issues" ADD COLUMN "deleted_at" timestamp(3) with time zone;
  ALTER TABLE "_issues_v" ADD COLUMN "version_deleted_at" timestamp(3) with time zone;
  ALTER TABLE "rubrics" ADD COLUMN "deleted_at" timestamp(3) with time zone;
  ALTER TABLE "people" ADD COLUMN "deleted_at" timestamp(3) with time zone;
  ALTER TABLE "brands" ADD COLUMN "deleted_at" timestamp(3) with time zone;
  ALTER TABLE "pages" ADD COLUMN "deleted_at" timestamp(3) with time zone;
  ALTER TABLE "_pages_v" ADD COLUMN "version_deleted_at" timestamp(3) with time zone;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "connector_sessions_id" integer;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "connector_clients_id" integer;
  ALTER TABLE "connector_sessions" ADD CONSTRAINT "connector_sessions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "connector_sessions" ADD CONSTRAINT "connector_sessions_client_id_connector_clients_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."connector_clients"("id") ON DELETE set null ON UPDATE no action;
  CREATE INDEX "connector_sessions_user_idx" ON "connector_sessions" USING btree ("user_id");
  CREATE INDEX "connector_sessions_client_idx" ON "connector_sessions" USING btree ("client_id");
  CREATE INDEX "connector_sessions_last_used_at_idx" ON "connector_sessions" USING btree ("last_used_at");
  CREATE INDEX "connector_sessions_code_hash_idx" ON "connector_sessions" USING btree ("code_hash");
  CREATE INDEX "connector_sessions_access_hash_idx" ON "connector_sessions" USING btree ("access_hash");
  CREATE INDEX "connector_sessions_refresh_hash_idx" ON "connector_sessions" USING btree ("refresh_hash");
  CREATE INDEX "connector_sessions_refresh_expires_at_idx" ON "connector_sessions" USING btree ("refresh_expires_at");
  CREATE INDEX "connector_sessions_updated_at_idx" ON "connector_sessions" USING btree ("updated_at");
  CREATE INDEX "connector_sessions_created_at_idx" ON "connector_sessions" USING btree ("created_at");
  CREATE UNIQUE INDEX "connector_clients_client_id_idx" ON "connector_clients" USING btree ("client_id");
  CREATE INDEX "connector_clients_last_used_at_idx" ON "connector_clients" USING btree ("last_used_at");
  CREATE INDEX "connector_clients_updated_at_idx" ON "connector_clients" USING btree ("updated_at");
  CREATE INDEX "connector_clients_created_at_idx" ON "connector_clients" USING btree ("created_at");
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_connector_sessions_fk" FOREIGN KEY ("connector_sessions_id") REFERENCES "public"."connector_sessions"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_connector_clients_fk" FOREIGN KEY ("connector_clients_id") REFERENCES "public"."connector_clients"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "articles_deleted_at_idx" ON "articles" USING btree ("deleted_at");
  CREATE INDEX "_articles_v_version_version_deleted_at_idx" ON "_articles_v" USING btree ("version_deleted_at");
  CREATE INDEX "issues_deleted_at_idx" ON "issues" USING btree ("deleted_at");
  CREATE INDEX "_issues_v_version_version_deleted_at_idx" ON "_issues_v" USING btree ("version_deleted_at");
  CREATE INDEX "rubrics_deleted_at_idx" ON "rubrics" USING btree ("deleted_at");
  CREATE INDEX "people_deleted_at_idx" ON "people" USING btree ("deleted_at");
  CREATE INDEX "brands_deleted_at_idx" ON "brands" USING btree ("deleted_at");
  CREATE INDEX "pages_deleted_at_idx" ON "pages" USING btree ("deleted_at");
  CREATE INDEX "_pages_v_version_version_deleted_at_idx" ON "_pages_v" USING btree ("version_deleted_at");
  CREATE INDEX "payload_locked_documents_rels_connector_sessions_id_idx" ON "payload_locked_documents_rels" USING btree ("connector_sessions_id");
  CREATE INDEX "payload_locked_documents_rels_connector_clients_id_idx" ON "payload_locked_documents_rels" USING btree ("connector_clients_id");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "connector_sessions" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "connector_clients" DISABLE ROW LEVEL SECURITY;
  DROP TABLE "connector_sessions" CASCADE;
  DROP TABLE "connector_clients" CASCADE;
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_connector_sessions_fk";
  
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_connector_clients_fk";
  
  DROP INDEX "articles_deleted_at_idx";
  DROP INDEX "_articles_v_version_version_deleted_at_idx";
  DROP INDEX "issues_deleted_at_idx";
  DROP INDEX "_issues_v_version_version_deleted_at_idx";
  DROP INDEX "rubrics_deleted_at_idx";
  DROP INDEX "people_deleted_at_idx";
  DROP INDEX "brands_deleted_at_idx";
  DROP INDEX "pages_deleted_at_idx";
  DROP INDEX "_pages_v_version_version_deleted_at_idx";
  DROP INDEX "payload_locked_documents_rels_connector_sessions_id_idx";
  DROP INDEX "payload_locked_documents_rels_connector_clients_id_idx";
  ALTER TABLE "articles" DROP COLUMN "deleted_at";
  ALTER TABLE "_articles_v" DROP COLUMN "version_deleted_at";
  ALTER TABLE "issues" DROP COLUMN "deleted_at";
  ALTER TABLE "_issues_v" DROP COLUMN "version_deleted_at";
  ALTER TABLE "rubrics" DROP COLUMN "deleted_at";
  ALTER TABLE "people" DROP COLUMN "deleted_at";
  ALTER TABLE "brands" DROP COLUMN "deleted_at";
  ALTER TABLE "pages" DROP COLUMN "deleted_at";
  ALTER TABLE "_pages_v" DROP COLUMN "version_deleted_at";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "connector_sessions_id";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "connector_clients_id";`)
}
