ALTER TABLE "audit_accesslog" ADD COLUMN "username" text;--> statement-breakpoint
UPDATE "audit_accesslog" SET "username" = "user"."username" FROM "user" WHERE "audit_accesslog"."user_id" = "user"."id";
