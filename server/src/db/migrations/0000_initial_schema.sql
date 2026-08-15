CREATE TYPE "public"."chat_role" AS ENUM('USER', 'ASSISTANT');--> statement-breakpoint
CREATE TYPE "public"."entry_source" AS ENUM('MANUAL', 'AI_IMAGE', 'CHAT');--> statement-breakpoint
CREATE TYPE "public"."meal_type" AS ENUM('BREAKFAST', 'LUNCH', 'DINNER', 'SNACK');--> statement-breakpoint
CREATE TABLE "chat_messages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"role" "chat_role" NOT NULL,
	"content" text NOT NULL,
	"metadata" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "food_entries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"food_name" text NOT NULL,
	"meal_type" "meal_type" NOT NULL,
	"quantity" numeric(8, 2) NOT NULL,
	"unit" text NOT NULL,
	"calories" numeric(8, 2) NOT NULL,
	"protein_g" numeric(8, 2) DEFAULT 0 NOT NULL,
	"carbs_g" numeric(8, 2) DEFAULT 0 NOT NULL,
	"fat_g" numeric(8, 2) DEFAULT 0 NOT NULL,
	"micronutrients" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"consumed_at" timestamp with time zone NOT NULL,
	"source" "entry_source" DEFAULT 'MANUAL' NOT NULL,
	"ai_confidence" numeric(3, 2),
	"image_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "food_entries_name_not_blank" CHECK (length(btrim("food_entries"."food_name")) > 0),
	CONSTRAINT "food_entries_unit_not_blank" CHECK (length(btrim("food_entries"."unit")) > 0),
	CONSTRAINT "food_entries_quantity_positive" CHECK ("food_entries"."quantity" > 0),
	CONSTRAINT "food_entries_calories_range" CHECK ("food_entries"."calories" >= 0 AND "food_entries"."calories" <= 5000),
	CONSTRAINT "food_entries_protein_non_negative" CHECK ("food_entries"."protein_g" >= 0),
	CONSTRAINT "food_entries_carbs_non_negative" CHECK ("food_entries"."carbs_g" >= 0),
	CONSTRAINT "food_entries_fat_non_negative" CHECK ("food_entries"."fat_g" >= 0),
	CONSTRAINT "food_entries_ai_confidence_range" CHECK ("food_entries"."ai_confidence" IS NULL OR ("food_entries"."ai_confidence" >= 0 AND "food_entries"."ai_confidence" <= 1)),
	CONSTRAINT "food_entries_manual_has_no_confidence" CHECK ("food_entries"."source" <> 'MANUAL' OR "food_entries"."ai_confidence" IS NULL)
);
--> statement-breakpoint
CREATE TABLE "health_goals" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"daily_calories" numeric(7, 2) NOT NULL,
	"protein_g" numeric(7, 2) DEFAULT 0 NOT NULL,
	"carbs_g" numeric(7, 2) DEFAULT 0 NOT NULL,
	"fat_g" numeric(7, 2) DEFAULT 0 NOT NULL,
	"target_weight_kg" numeric(6, 2),
	"start_date" date NOT NULL,
	"end_date" date,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "health_goals_calories_positive" CHECK ("health_goals"."daily_calories" > 0),
	CONSTRAINT "health_goals_protein_non_negative" CHECK ("health_goals"."protein_g" >= 0),
	CONSTRAINT "health_goals_carbs_non_negative" CHECK ("health_goals"."carbs_g" >= 0),
	CONSTRAINT "health_goals_fat_non_negative" CHECK ("health_goals"."fat_g" >= 0),
	CONSTRAINT "health_goals_weight_positive" CHECK ("health_goals"."target_weight_kg" IS NULL OR "health_goals"."target_weight_kg" > 0),
	CONSTRAINT "health_goals_range_ordered" CHECK ("health_goals"."end_date" IS NULL OR "health_goals"."end_date" >= "health_goals"."start_date")
);
--> statement-breakpoint
CREATE TABLE "image_uploads" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"url" text,
	"cloudinary_public_id" text,
	"extraction" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"confidence" numeric(3, 2),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "image_uploads_confidence_range" CHECK ("image_uploads"."confidence" IS NULL OR ("image_uploads"."confidence" >= 0 AND "image_uploads"."confidence" <= 1))
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"email" text NOT NULL,
	"password_hash" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "users_email_unique" UNIQUE("email"),
	CONSTRAINT "users_name_not_blank" CHECK (length(btrim("users"."name")) > 0),
	CONSTRAINT "users_email_lowercase" CHECK ("users"."email" = lower("users"."email")),
	CONSTRAINT "users_email_shape" CHECK ("users"."email" LIKE '%_@_%.__%')
);
--> statement-breakpoint
ALTER TABLE "chat_messages" ADD CONSTRAINT "chat_messages_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "food_entries" ADD CONSTRAINT "food_entries_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "food_entries" ADD CONSTRAINT "food_entries_image_id_image_uploads_id_fk" FOREIGN KEY ("image_id") REFERENCES "public"."image_uploads"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "health_goals" ADD CONSTRAINT "health_goals_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "image_uploads" ADD CONSTRAINT "image_uploads_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "ix_chat_messages_user_created" ON "chat_messages" USING btree ("user_id","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "ix_food_entries_user_consumed" ON "food_entries" USING btree ("user_id","consumed_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "ix_food_entries_user_meal_consumed" ON "food_entries" USING btree ("user_id","meal_type","consumed_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "ix_health_goals_user_start" ON "health_goals" USING btree ("user_id","start_date" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "ix_image_uploads_user_created" ON "image_uploads" USING btree ("user_id","created_at" DESC NULLS LAST);