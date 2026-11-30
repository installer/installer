CREATE TABLE "installs" (
	"repo" text NOT NULL,
	"platform" text NOT NULL,
	"day" date NOT NULL,
	"count" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "installs_repo_platform_day_pk" PRIMARY KEY("repo","platform","day")
);
--> statement-breakpoint
CREATE INDEX "installs_day_idx" ON "installs" USING btree ("day");