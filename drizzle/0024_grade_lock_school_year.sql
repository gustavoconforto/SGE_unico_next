ALTER TABLE "grades_gradelock" DROP CONSTRAINT "unique_grade_lock";--> statement-breakpoint
ALTER TABLE "grades_gradelock" ADD COLUMN "school_year_id" bigint;--> statement-breakpoint
-- An existing lock belongs to the school year it was made in, else to the latest one that had begun; none: it goes
UPDATE "grades_gradelock" l SET "school_year_id" = (
	SELECT y."id" FROM "enrollments_schoolyear" y
	WHERE y."begins" <= (l."created_at" AT TIME ZONE 'America/Sao_Paulo')::date
	ORDER BY y."ends" >= (l."created_at" AT TIME ZONE 'America/Sao_Paulo')::date DESC, y."begins" DESC
	LIMIT 1
);--> statement-breakpoint
DELETE FROM "grades_gradelock" WHERE "school_year_id" IS NULL;--> statement-breakpoint
ALTER TABLE "grades_gradelock" ALTER COLUMN "school_year_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "grades_gradelock" ADD CONSTRAINT "grades_gradelock_school_year_id_fk_enrollments_schoolyear_id" FOREIGN KEY ("school_year_id") REFERENCES "public"."enrollments_schoolyear"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "grades_gradelock" ADD CONSTRAINT "unique_grade_lock" UNIQUE("school_year_id","subject_id","bimester");
