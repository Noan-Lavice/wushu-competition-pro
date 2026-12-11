-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "RoleScope" AS ENUM ('GLOBAL', 'COMPETITION', 'ARENA');

-- CreateEnum
CREATE TYPE "SessionClient" AS ENUM ('WEB', 'DEVICE');

-- CreateEnum
CREATE TYPE "CompetitionStatus" AS ENUM ('PREPARATION', 'REGISTRATION_OPEN', 'REGISTRATION_CLOSED', 'IN_PROGRESS', 'FINISHED', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "Discipline" AS ENUM ('TAOLU', 'SANDA');

-- CreateEnum
CREATE TYPE "Sex" AS ENUM ('MALE', 'FEMALE');

-- CreateEnum
CREATE TYPE "CategorySex" AS ENUM ('MALE', 'FEMALE', 'MIXED');

-- CreateEnum
CREATE TYPE "RuleScopeLevel" AS ENUM ('IWUF', 'FEDERAL', 'NATIONAL', 'REGIONAL', 'COMPETITION');

-- CreateEnum
CREATE TYPE "RuleVersionStatus" AS ENUM ('DRAFT', 'VALIDATED', 'RETIRED');

-- CreateEnum
CREATE TYPE "RegistrationStatus" AS ENUM ('PENDING', 'VALIDATED', 'REJECTED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "AdministrativeStatus" AS ENUM ('INCOMPLETE', 'COMPLETE', 'VERIFIED');

-- CreateEnum
CREATE TYPE "PaymentStatus" AS ENUM ('NOT_REQUIRED', 'DUE', 'PAID', 'WAIVED', 'REFUNDED');

-- CreateEnum
CREATE TYPE "WeighInStatus" AS ENUM ('NOT_REQUIRED', 'PENDING', 'PASSED', 'FAILED');

-- CreateEnum
CREATE TYPE "WeighInResult" AS ENUM ('COMPLIANT', 'NON_COMPLIANT');

-- CreateEnum
CREATE TYPE "ArenaStatus" AS ENUM ('ACTIVE', 'PAUSED', 'CLOSED');

-- CreateEnum
CREATE TYPE "OfficialFunction" AS ENUM ('ARENA_MANAGER', 'CENTRAL_REFEREE', 'SANDA_JUDGE', 'TAOLU_JUDGE', 'TABLE_SECRETARY', 'TIMEKEEPER', 'OTHER');

-- CreateEnum
CREATE TYPE "BracketFormat" AS ENUM ('SINGLE_ELIMINATION', 'ROUND_ROBIN', 'QUALIFICATION', 'COMBINED');

-- CreateEnum
CREATE TYPE "BracketStatus" AS ENUM ('DRAFT', 'DRAWN', 'LOCKED', 'IN_PROGRESS', 'COMPLETED');

-- CreateEnum
CREATE TYPE "MatchStatus" AS ENUM ('SCHEDULED', 'READY', 'IN_PROGRESS', 'PAUSED', 'FINISHED', 'VALIDATED', 'PUBLISHED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "Corner" AS ENUM ('RED', 'BLUE');

-- CreateEnum
CREATE TYPE "WinMethod" AS ENUM ('POINTS', 'DECISION', 'TECHNICAL', 'ABANDON', 'DISQUALIFICATION', 'FORFEIT', 'WALKOVER', 'OTHER');

-- CreateEnum
CREATE TYPE "RoundStatus" AS ENUM ('PENDING', 'IN_PROGRESS', 'REST', 'FINISHED');

-- CreateEnum
CREATE TYPE "ScoreEventStatus" AS ENUM ('RECORDED', 'VALIDATED', 'REJECTED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "PerformanceStatus" AS ENUM ('SCHEDULED', 'CALLED', 'IN_PROGRESS', 'SCORING', 'SCORED', 'VALIDATED', 'PUBLISHED', 'DID_NOT_START', 'CANCELLED');

-- CreateEnum
CREATE TYPE "JudgeScoreStatus" AS ENUM ('DRAFT', 'SUBMITTED', 'ACCEPTED', 'SUPERSEDED', 'REJECTED');

-- CreateEnum
CREATE TYPE "RankingScope" AS ENUM ('CATEGORY', 'DISCIPLINE', 'CLUB', 'SEX', 'OVERALL');

-- CreateEnum
CREATE TYPE "Medal" AS ENUM ('GOLD', 'SILVER', 'BRONZE');

-- CreateEnum
CREATE TYPE "ResultEntityType" AS ENUM ('MATCH', 'PERFORMANCE', 'RANKING');

-- CreateEnum
CREATE TYPE "DevicePlatform" AS ENUM ('ANDROID', 'IOS', 'WINDOWS', 'MACOS', 'LINUX', 'WEB', 'OTHER');

-- CreateEnum
CREATE TYPE "DeviceKind" AS ENUM ('MOBILE', 'TABLET', 'ARENA_COMPUTER', 'PUBLIC_DISPLAY');

-- CreateEnum
CREATE TYPE "DeviceStatus" AS ENUM ('PENDING', 'AUTHORIZED', 'REVOKED');

-- CreateEnum
CREATE TYPE "SyncEventStatus" AS ENUM ('RECEIVED', 'APPLIED', 'DUPLICATE', 'REJECTED', 'CONFLICT');

-- CreateEnum
CREATE TYPE "BackupType" AS ENUM ('MANUAL', 'AUTOMATIC', 'PRE_RESTORE');

-- CreateEnum
CREATE TYPE "BackupScope" AS ENUM ('FULL', 'COMPETITION');

-- CreateEnum
CREATE TYPE "BackupStatus" AS ENUM ('RUNNING', 'SUCCEEDED', 'FAILED', 'VERIFIED', 'CORRUPTED');

-- CreateEnum
CREATE TYPE "DisplayMode" AS ENUM ('SANDA', 'TAOLU', 'GENERAL');

-- CreateTable
CREATE TABLE "system_settings" (
    "key" TEXT NOT NULL,
    "value" JSONB NOT NULL,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "system_settings_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "users" (
    "id" UUID NOT NULL,
    "username" VARCHAR(50) NOT NULL,
    "display_name" VARCHAR(120) NOT NULL,
    "email" VARCHAR(200),
    "password_hash" TEXT NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "must_change_password" BOOLEAN NOT NULL DEFAULT true,
    "password_changed_at" TIMESTAMPTZ(3),
    "failed_login_attempts" INTEGER NOT NULL DEFAULT 0,
    "locked_until" TIMESTAMPTZ(3),
    "last_login_at" TIMESTAMPTZ(3),
    "anonymized_at" TIMESTAMPTZ(3),
    "created_by_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "roles" (
    "id" UUID NOT NULL,
    "code" VARCHAR(60) NOT NULL,
    "label" VARCHAR(120) NOT NULL,
    "description" VARCHAR(500),
    "is_system" BOOLEAN NOT NULL DEFAULT false,
    "allowed_scopes" "RoleScope"[],
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "roles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "permissions" (
    "id" UUID NOT NULL,
    "code" VARCHAR(80) NOT NULL,
    "module" VARCHAR(40) NOT NULL,
    "label" VARCHAR(120) NOT NULL,
    "description" VARCHAR(500) NOT NULL,
    "sensitive" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "permissions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "role_permissions" (
    "role_id" UUID NOT NULL,
    "permission_id" UUID NOT NULL,

    CONSTRAINT "role_permissions_pkey" PRIMARY KEY ("role_id","permission_id")
);

-- CreateTable
CREATE TABLE "user_roles" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "role_id" UUID NOT NULL,
    "competition_id" UUID,
    "arena_id" UUID,
    "granted_by_id" UUID,
    "granted_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "user_roles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sessions" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "token_hash" CHAR(64) NOT NULL,
    "client" "SessionClient" NOT NULL DEFAULT 'WEB',
    "device_id" UUID,
    "ip" VARCHAR(64),
    "user_agent" VARCHAR(400),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "last_seen_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "revoked_at" TIMESTAMPTZ(3),
    "revoked_reason" VARCHAR(200),

    CONSTRAINT "sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "login_events" (
    "id" UUID NOT NULL,
    "at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "username" VARCHAR(50) NOT NULL,
    "user_id" UUID,
    "success" BOOLEAN NOT NULL,
    "reason" VARCHAR(100),
    "ip" VARCHAR(64),
    "user_agent" VARCHAR(400),
    "device_id" UUID,

    CONSTRAINT "login_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "audit_logs" (
    "id" BIGSERIAL NOT NULL,
    "at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actor_user_id" UUID,
    "actor_device_id" UUID,
    "action" VARCHAR(100) NOT NULL,
    "entity_type" VARCHAR(60),
    "entity_id" VARCHAR(64),
    "competition_id" UUID,
    "before" JSONB,
    "after" JSONB,
    "metadata" JSONB,
    "ip" VARCHAR(64),
    "user_agent" VARCHAR(400),

    CONSTRAINT "audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "federations" (
    "id" UUID NOT NULL,
    "name" VARCHAR(200) NOT NULL,
    "short_name" VARCHAR(40),
    "code" VARCHAR(20),
    "country" CHAR(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "federations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "clubs" (
    "id" UUID NOT NULL,
    "name" VARCHAR(200) NOT NULL,
    "short_name" VARCHAR(40),
    "federation_id" UUID,
    "country" CHAR(3),
    "city" VARCHAR(120),
    "contact_name" VARCHAR(120),
    "contact_email" VARCHAR(200),
    "contact_phone" VARCHAR(40),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "clubs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "rule_sets" (
    "id" UUID NOT NULL,
    "code" VARCHAR(60) NOT NULL,
    "name" VARCHAR(200) NOT NULL,
    "description" TEXT,
    "discipline" "Discipline" NOT NULL,
    "scope" "RuleScopeLevel" NOT NULL,
    "federation_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "rule_sets_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "rule_versions" (
    "id" UUID NOT NULL,
    "rule_set_id" UUID NOT NULL,
    "version" VARCHAR(40) NOT NULL,
    "status" "RuleVersionStatus" NOT NULL DEFAULT 'DRAFT',
    "config" JSONB NOT NULL,
    "source_title" VARCHAR(300) NOT NULL,
    "source_edition" VARCHAR(100),
    "source_reference" VARCHAR(500),
    "effective_from" DATE,
    "checksum" CHAR(64),
    "notes" TEXT,
    "created_by_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "validated_by_id" UUID,
    "validated_at" TIMESTAMPTZ(3),

    CONSTRAINT "rule_versions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "competitions" (
    "id" UUID NOT NULL,
    "name" VARCHAR(200) NOT NULL,
    "logo_path" VARCHAR(500),
    "poster_path" VARCHAR(500),
    "organizer_name" VARCHAR(200) NOT NULL,
    "federation_id" UUID,
    "country" CHAR(3) NOT NULL,
    "city" VARCHAR(120) NOT NULL,
    "address" VARCHAR(300),
    "start_date" DATE NOT NULL,
    "end_date" DATE NOT NULL,
    "age_reference_date" DATE,
    "disciplines" "Discipline"[],
    "status" "CompetitionStatus" NOT NULL DEFAULT 'PREPARATION',
    "taolu_rule_version_id" UUID,
    "sanda_rule_version_id" UUID,
    "registration_opens_at" TIMESTAMPTZ(3),
    "registration_closes_at" TIMESTAMPTZ(3),
    "duplicated_from_id" UUID,
    "closed_at" TIMESTAMPTZ(3),
    "archived_at" TIMESTAMPTZ(3),
    "created_by_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "competitions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "competition_settings" (
    "id" UUID NOT NULL,
    "competition_id" UUID NOT NULL,
    "key" VARCHAR(100) NOT NULL,
    "value" JSONB NOT NULL,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "competition_settings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "age_categories" (
    "id" UUID NOT NULL,
    "competition_id" UUID,
    "rule_version_id" UUID,
    "discipline" "Discipline",
    "code" VARCHAR(40) NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "sex" "CategorySex",
    "min_age" INTEGER,
    "max_age" INTEGER,
    "sort_order" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "age_categories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "weight_categories" (
    "id" UUID NOT NULL,
    "competition_id" UUID,
    "rule_version_id" UUID,
    "age_category_id" UUID,
    "code" VARCHAR(40) NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "sex" "Sex" NOT NULL,
    "min_weight_kg" DECIMAL(5,2),
    "max_weight_kg" DECIMAL(5,2),
    "is_federal_exception" BOOLEAN NOT NULL DEFAULT false,
    "notes" TEXT,
    "sort_order" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "weight_categories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "categories" (
    "id" UUID NOT NULL,
    "competition_id" UUID NOT NULL,
    "discipline" "Discipline" NOT NULL,
    "code" VARCHAR(40) NOT NULL,
    "name" VARCHAR(200) NOT NULL,
    "sex" "CategorySex" NOT NULL,
    "age_category_id" UUID,
    "weight_category_id" UUID,
    "taolu_event" VARCHAR(80),
    "weapon" VARCHAR(80),
    "level" VARCHAR(80),
    "technical_category" VARCHAR(80),
    "bracket_format" "BracketFormat",
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "categories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "athletes" (
    "id" UUID NOT NULL,
    "first_name" VARCHAR(100) NOT NULL,
    "last_name" VARCHAR(100) NOT NULL,
    "birth_date" DATE NOT NULL,
    "sex" "Sex" NOT NULL,
    "nationality" CHAR(3),
    "country" CHAR(3),
    "club_id" UUID,
    "federation_id" UUID,
    "license_number" VARCHAR(60),
    "photo_path" VARCHAR(500),
    "level" VARCHAR(80),
    "administrative_status" "AdministrativeStatus" NOT NULL DEFAULT 'INCOMPLETE',
    "notes" TEXT,
    "anonymized_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "athletes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "athlete_documents" (
    "id" UUID NOT NULL,
    "athlete_id" UUID NOT NULL,
    "type" VARCHAR(60) NOT NULL,
    "file_name" VARCHAR(255) NOT NULL,
    "storage_path" VARCHAR(500) NOT NULL,
    "mime_type" VARCHAR(100) NOT NULL,
    "size_bytes" INTEGER NOT NULL,
    "sha256" CHAR(64),
    "expires_at" DATE,
    "uploaded_by_id" UUID,
    "uploaded_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "athlete_documents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "registrations" (
    "id" UUID NOT NULL,
    "competition_id" UUID NOT NULL,
    "athlete_id" UUID NOT NULL,
    "category_id" UUID,
    "club_id" UUID,
    "discipline" "Discipline" NOT NULL,
    "status" "RegistrationStatus" NOT NULL DEFAULT 'PENDING',
    "administrative_status" "AdministrativeStatus" NOT NULL DEFAULT 'INCOMPLETE',
    "weigh_in_status" "WeighInStatus" NOT NULL DEFAULT 'NOT_REQUIRED',
    "payment_status" "PaymentStatus" NOT NULL DEFAULT 'NOT_REQUIRED',
    "fee_amount_cents" INTEGER,
    "bib_number" VARCHAR(20),
    "age_at_reference" INTEGER,
    "declared_weight_kg" DECIMAL(5,2),
    "notes" TEXT,
    "registered_by_id" UUID,
    "validated_by_id" UUID,
    "validated_at" TIMESTAMPTZ(3),
    "cancelled_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "registrations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "weigh_ins" (
    "id" UUID NOT NULL,
    "competition_id" UUID NOT NULL,
    "registration_id" UUID NOT NULL,
    "athlete_id" UUID NOT NULL,
    "measured_weight_kg" DECIMAL(5,2) NOT NULL,
    "measured_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "officer_id" UUID NOT NULL,
    "planned_weight_category_id" UUID,
    "validated_weight_category_id" UUID,
    "result" "WeighInResult" NOT NULL,
    "attempt_number" INTEGER NOT NULL DEFAULT 1,
    "reweigh_authorized_by_id" UUID,
    "notes" TEXT,

    CONSTRAINT "weigh_ins_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "arenas" (
    "id" UUID NOT NULL,
    "competition_id" UUID NOT NULL,
    "number" INTEGER NOT NULL,
    "name" VARCHAR(80) NOT NULL,
    "status" "ArenaStatus" NOT NULL DEFAULT 'ACTIVE',
    "color" VARCHAR(20),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "arenas_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "arena_assignments" (
    "id" UUID NOT NULL,
    "arena_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "function" "OfficialFunction" NOT NULL,
    "starts_at" TIMESTAMPTZ(3),
    "ends_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "arena_assignments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "referees" (
    "id" UUID NOT NULL,
    "competition_id" UUID NOT NULL,
    "user_id" UUID,
    "first_name" VARCHAR(100) NOT NULL,
    "last_name" VARCHAR(100) NOT NULL,
    "license_number" VARCHAR(60),
    "grade" VARCHAR(60),
    "federation_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "referees_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "judges" (
    "id" UUID NOT NULL,
    "competition_id" UUID NOT NULL,
    "user_id" UUID,
    "discipline" "Discipline" NOT NULL,
    "first_name" VARCHAR(100) NOT NULL,
    "last_name" VARCHAR(100) NOT NULL,
    "license_number" VARCHAR(60),
    "grade" VARCHAR(60),
    "federation_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "judges_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "judge_assignments" (
    "id" UUID NOT NULL,
    "competition_id" UUID NOT NULL,
    "judge_id" UUID NOT NULL,
    "discipline" "Discipline" NOT NULL,
    "arena_id" UUID,
    "category_id" UUID,
    "match_id" UUID,
    "panel_group" VARCHAR(20),
    "seat_number" INTEGER,
    "starts_at" TIMESTAMPTZ(3),
    "ends_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "judge_assignments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "brackets" (
    "id" UUID NOT NULL,
    "competition_id" UUID NOT NULL,
    "category_id" UUID NOT NULL,
    "format" "BracketFormat" NOT NULL,
    "status" "BracketStatus" NOT NULL DEFAULT 'DRAFT',
    "draw_seed" VARCHAR(100),
    "drawn_at" TIMESTAMPTZ(3),
    "drawn_by_id" UUID,
    "version" INTEGER NOT NULL DEFAULT 1,
    "config" JSONB,
    "locked_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "brackets_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "bracket_entries" (
    "id" UUID NOT NULL,
    "bracket_id" UUID NOT NULL,
    "registration_id" UUID,
    "seed" INTEGER,
    "position" INTEGER NOT NULL,
    "pool_number" INTEGER,
    "is_bye" BOOLEAN NOT NULL DEFAULT false,
    "withdrawn_at" TIMESTAMPTZ(3),

    CONSTRAINT "bracket_entries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "matches" (
    "id" UUID NOT NULL,
    "competition_id" UUID NOT NULL,
    "category_id" UUID NOT NULL,
    "bracket_id" UUID,
    "arena_id" UUID,
    "rule_version_id" UUID,
    "number" INTEGER NOT NULL,
    "round_label" VARCHAR(60),
    "bracket_round" INTEGER,
    "bracket_position" INTEGER,
    "sequence" INTEGER,
    "scheduled_at" TIMESTAMPTZ(3),
    "red_registration_id" UUID,
    "blue_registration_id" UUID,
    "status" "MatchStatus" NOT NULL DEFAULT 'SCHEDULED',
    "rounds_count" INTEGER NOT NULL,
    "round_duration_sec" INTEGER NOT NULL,
    "rest_duration_sec" INTEGER NOT NULL,
    "winner_corner" "Corner",
    "win_method" "WinMethod",
    "win_method_detail" VARCHAR(200),
    "result_validated_by_id" UUID,
    "result_validated_at" TIMESTAMPTZ(3),
    "published_at" TIMESTAMPTZ(3),
    "next_match_id" UUID,
    "next_match_corner" "Corner",
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "matches_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "match_rounds" (
    "id" UUID NOT NULL,
    "match_id" UUID NOT NULL,
    "round_number" INTEGER NOT NULL,
    "status" "RoundStatus" NOT NULL DEFAULT 'PENDING',
    "started_at" TIMESTAMPTZ(3),
    "ended_at" TIMESTAMPTZ(3),
    "elapsed_ms" INTEGER NOT NULL DEFAULT 0,
    "winner_corner" "Corner",
    "red_score" INTEGER,
    "blue_score" INTEGER,

    CONSTRAINT "match_rounds_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "score_events" (
    "id" UUID NOT NULL,
    "match_id" UUID NOT NULL,
    "round_number" INTEGER,
    "client_event_id" UUID NOT NULL,
    "device_id" UUID,
    "author_user_id" UUID,
    "type" VARCHAR(60) NOT NULL,
    "corner" "Corner",
    "value" INTEGER NOT NULL DEFAULT 0,
    "clock_ms" INTEGER,
    "occurred_at" TIMESTAMPTZ(3) NOT NULL,
    "received_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "status" "ScoreEventStatus" NOT NULL DEFAULT 'RECORDED',
    "validated_by_id" UUID,
    "validated_at" TIMESTAMPTZ(3),
    "supersedes_id" UUID,
    "reason" VARCHAR(300),

    CONSTRAINT "score_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "penalties" (
    "id" UUID NOT NULL,
    "match_id" UUID NOT NULL,
    "score_event_id" UUID,
    "round_number" INTEGER,
    "corner" "Corner" NOT NULL,
    "type" VARCHAR(60) NOT NULL,
    "value" INTEGER NOT NULL DEFAULT 0,
    "issued_by_id" UUID,
    "issued_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "cancelled_at" TIMESTAMPTZ(3),
    "reason" VARCHAR(300),

    CONSTRAINT "penalties_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "taolu_performances" (
    "id" UUID NOT NULL,
    "competition_id" UUID NOT NULL,
    "category_id" UUID NOT NULL,
    "registration_id" UUID NOT NULL,
    "arena_id" UUID,
    "rule_version_id" UUID,
    "phase" INTEGER NOT NULL DEFAULT 1,
    "order" INTEGER NOT NULL,
    "event" VARCHAR(80),
    "weapon" VARCHAR(80),
    "status" "PerformanceStatus" NOT NULL DEFAULT 'SCHEDULED',
    "scheduled_at" TIMESTAMPTZ(3),
    "started_at" TIMESTAMPTZ(3),
    "finished_at" TIMESTAMPTZ(3),
    "final_score" DECIMAL(7,3),
    "computation_details" JSONB,
    "computed_at" TIMESTAMPTZ(3),
    "validated_by_id" UUID,
    "validated_at" TIMESTAMPTZ(3),
    "published_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "taolu_performances_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "judge_scores" (
    "id" UUID NOT NULL,
    "performance_id" UUID NOT NULL,
    "judge_id" UUID NOT NULL,
    "judge_assignment_id" UUID,
    "panel_group" VARCHAR(20) NOT NULL,
    "seat_number" INTEGER,
    "score" DECIMAL(7,3),
    "status" "JudgeScoreStatus" NOT NULL DEFAULT 'DRAFT',
    "client_event_id" UUID NOT NULL,
    "device_id" UUID,
    "submitted_at" TIMESTAMPTZ(3),
    "received_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "supersedes_id" UUID,

    CONSTRAINT "judge_scores_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "score_components" (
    "id" UUID NOT NULL,
    "judge_score_id" UUID NOT NULL,
    "code" VARCHAR(60) NOT NULL,
    "value" DECIMAL(7,3) NOT NULL,
    "note" VARCHAR(300),

    CONSTRAINT "score_components_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "deductions" (
    "id" UUID NOT NULL,
    "performance_id" UUID NOT NULL,
    "judge_score_id" UUID,
    "code" VARCHAR(60) NOT NULL,
    "value" DECIMAL(6,3) NOT NULL,
    "description" VARCHAR(300),
    "applied_by_id" UUID,
    "applied_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "cancelled_at" TIMESTAMPTZ(3),

    CONSTRAINT "deductions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "rankings" (
    "id" UUID NOT NULL,
    "competition_id" UUID NOT NULL,
    "scope" "RankingScope" NOT NULL,
    "category_id" UUID,
    "discipline" "Discipline",
    "sex" "CategorySex",
    "club_id" UUID,
    "registration_id" UUID,
    "rank" INTEGER NOT NULL,
    "score" DECIMAL(9,3),
    "points" INTEGER,
    "medal" "Medal",
    "tie_break_details" JSONB,
    "version" INTEGER NOT NULL DEFAULT 1,
    "computed_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "is_published" BOOLEAN NOT NULL DEFAULT false,
    "published_at" TIMESTAMPTZ(3),

    CONSTRAINT "rankings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "result_revisions" (
    "id" UUID NOT NULL,
    "entity_type" "ResultEntityType" NOT NULL,
    "entity_id" UUID NOT NULL,
    "revision" INTEGER NOT NULL,
    "data" JSONB NOT NULL,
    "reason" VARCHAR(500),
    "created_by_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "result_revisions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "devices" (
    "id" UUID NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "platform" "DevicePlatform" NOT NULL,
    "kind" "DeviceKind" NOT NULL,
    "status" "DeviceStatus" NOT NULL DEFAULT 'PENDING',
    "token_hash" CHAR(64),
    "app_version" VARCHAR(40),
    "competition_id" UUID,
    "arena_id" UUID,
    "pairing_session_id" UUID,
    "last_seen_at" TIMESTAMPTZ(3),
    "last_ip" VARCHAR(64),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "authorized_by_id" UUID,
    "authorized_at" TIMESTAMPTZ(3),
    "revoked_by_id" UUID,
    "revoked_at" TIMESTAMPTZ(3),
    "revoked_reason" VARCHAR(300),

    CONSTRAINT "devices_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pairing_sessions" (
    "id" UUID NOT NULL,
    "token_hash" CHAR(64) NOT NULL,
    "created_by_id" UUID NOT NULL,
    "competition_id" UUID,
    "arena_id" UUID,
    "max_uses" INTEGER NOT NULL DEFAULT 1,
    "use_count" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "revoked_at" TIMESTAMPTZ(3),

    CONSTRAINT "pairing_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sync_events" (
    "id" UUID NOT NULL,
    "client_event_id" UUID NOT NULL,
    "device_id" UUID NOT NULL,
    "user_id" UUID,
    "kind" VARCHAR(60) NOT NULL,
    "payload" JSONB NOT NULL,
    "client_created_at" TIMESTAMPTZ(3) NOT NULL,
    "received_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "processed_at" TIMESTAMPTZ(3),
    "status" "SyncEventStatus" NOT NULL DEFAULT 'RECEIVED',
    "error" TEXT,
    "result_entity_type" VARCHAR(60),
    "result_entity_id" UUID,

    CONSTRAINT "sync_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "backups" (
    "id" UUID NOT NULL,
    "type" "BackupType" NOT NULL,
    "scope" "BackupScope" NOT NULL,
    "competition_id" UUID,
    "status" "BackupStatus" NOT NULL DEFAULT 'RUNNING',
    "directory" VARCHAR(500) NOT NULL,
    "file_name" VARCHAR(255) NOT NULL,
    "size_bytes" BIGINT,
    "checksum_sha256" CHAR(64),
    "schema_version" VARCHAR(100),
    "started_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finished_at" TIMESTAMPTZ(3),
    "verified_at" TIMESTAMPTZ(3),
    "error" TEXT,
    "created_by_id" UUID,

    CONSTRAINT "backups_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public_display_settings" (
    "id" UUID NOT NULL,
    "competition_id" UUID NOT NULL,
    "arena_id" UUID,
    "device_id" UUID,
    "name" VARCHAR(120) NOT NULL,
    "mode" "DisplayMode" NOT NULL,
    "config" JSONB NOT NULL,
    "access_token_hash" CHAR(64),
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "public_display_settings_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "users_username_key" ON "users"("username");

-- CreateIndex
CREATE INDEX "users_is_active_idx" ON "users"("is_active");

-- CreateIndex
CREATE UNIQUE INDEX "roles_code_key" ON "roles"("code");

-- CreateIndex
CREATE UNIQUE INDEX "permissions_code_key" ON "permissions"("code");

-- CreateIndex
CREATE INDEX "role_permissions_permission_id_idx" ON "role_permissions"("permission_id");

-- CreateIndex
CREATE INDEX "user_roles_role_id_idx" ON "user_roles"("role_id");

-- CreateIndex
CREATE INDEX "user_roles_competition_id_idx" ON "user_roles"("competition_id");

-- CreateIndex
CREATE INDEX "user_roles_arena_id_idx" ON "user_roles"("arena_id");

-- CreateIndex
CREATE UNIQUE INDEX "user_roles_user_id_role_id_competition_id_arena_id_key" ON "user_roles"("user_id", "role_id", "competition_id", "arena_id");

-- CreateIndex
CREATE UNIQUE INDEX "sessions_token_hash_key" ON "sessions"("token_hash");

-- CreateIndex
CREATE INDEX "sessions_user_id_idx" ON "sessions"("user_id");

-- CreateIndex
CREATE INDEX "sessions_expires_at_idx" ON "sessions"("expires_at");

-- CreateIndex
CREATE INDEX "sessions_device_id_idx" ON "sessions"("device_id");

-- CreateIndex
CREATE INDEX "login_events_username_at_idx" ON "login_events"("username", "at");

-- CreateIndex
CREATE INDEX "login_events_at_idx" ON "login_events"("at");

-- CreateIndex
CREATE INDEX "audit_logs_at_idx" ON "audit_logs"("at");

-- CreateIndex
CREATE INDEX "audit_logs_action_idx" ON "audit_logs"("action");

-- CreateIndex
CREATE INDEX "audit_logs_entity_type_entity_id_idx" ON "audit_logs"("entity_type", "entity_id");

-- CreateIndex
CREATE INDEX "audit_logs_competition_id_idx" ON "audit_logs"("competition_id");

-- CreateIndex
CREATE INDEX "audit_logs_actor_user_id_idx" ON "audit_logs"("actor_user_id");

-- CreateIndex
CREATE UNIQUE INDEX "federations_code_key" ON "federations"("code");

-- CreateIndex
CREATE INDEX "federations_name_idx" ON "federations"("name");

-- CreateIndex
CREATE INDEX "clubs_name_idx" ON "clubs"("name");

-- CreateIndex
CREATE INDEX "clubs_federation_id_idx" ON "clubs"("federation_id");

-- CreateIndex
CREATE UNIQUE INDEX "rule_sets_code_key" ON "rule_sets"("code");

-- CreateIndex
CREATE UNIQUE INDEX "rule_versions_rule_set_id_version_key" ON "rule_versions"("rule_set_id", "version");

-- CreateIndex
CREATE INDEX "competitions_status_idx" ON "competitions"("status");

-- CreateIndex
CREATE INDEX "competitions_start_date_idx" ON "competitions"("start_date");

-- CreateIndex
CREATE UNIQUE INDEX "competition_settings_competition_id_key_key" ON "competition_settings"("competition_id", "key");

-- CreateIndex
CREATE INDEX "age_categories_competition_id_idx" ON "age_categories"("competition_id");

-- CreateIndex
CREATE INDEX "age_categories_rule_version_id_idx" ON "age_categories"("rule_version_id");

-- CreateIndex
CREATE INDEX "weight_categories_competition_id_idx" ON "weight_categories"("competition_id");

-- CreateIndex
CREATE INDEX "weight_categories_rule_version_id_idx" ON "weight_categories"("rule_version_id");

-- CreateIndex
CREATE INDEX "categories_competition_id_discipline_idx" ON "categories"("competition_id", "discipline");

-- CreateIndex
CREATE UNIQUE INDEX "categories_competition_id_code_key" ON "categories"("competition_id", "code");

-- CreateIndex
CREATE INDEX "athletes_last_name_first_name_idx" ON "athletes"("last_name", "first_name");

-- CreateIndex
CREATE INDEX "athletes_club_id_idx" ON "athletes"("club_id");

-- CreateIndex
CREATE INDEX "athletes_federation_id_idx" ON "athletes"("federation_id");

-- CreateIndex
CREATE INDEX "athletes_license_number_idx" ON "athletes"("license_number");

-- CreateIndex
CREATE INDEX "athletes_birth_date_idx" ON "athletes"("birth_date");

-- CreateIndex
CREATE INDEX "athlete_documents_athlete_id_idx" ON "athlete_documents"("athlete_id");

-- CreateIndex
CREATE INDEX "registrations_competition_id_status_idx" ON "registrations"("competition_id", "status");

-- CreateIndex
CREATE INDEX "registrations_category_id_idx" ON "registrations"("category_id");

-- CreateIndex
CREATE INDEX "registrations_athlete_id_idx" ON "registrations"("athlete_id");

-- CreateIndex
CREATE UNIQUE INDEX "registrations_competition_id_athlete_id_category_id_key" ON "registrations"("competition_id", "athlete_id", "category_id");

-- CreateIndex
CREATE INDEX "weigh_ins_competition_id_measured_at_idx" ON "weigh_ins"("competition_id", "measured_at");

-- CreateIndex
CREATE UNIQUE INDEX "weigh_ins_registration_id_attempt_number_key" ON "weigh_ins"("registration_id", "attempt_number");

-- CreateIndex
CREATE UNIQUE INDEX "arenas_competition_id_number_key" ON "arenas"("competition_id", "number");

-- CreateIndex
CREATE INDEX "arena_assignments_arena_id_idx" ON "arena_assignments"("arena_id");

-- CreateIndex
CREATE INDEX "arena_assignments_user_id_idx" ON "arena_assignments"("user_id");

-- CreateIndex
CREATE INDEX "referees_competition_id_idx" ON "referees"("competition_id");

-- CreateIndex
CREATE INDEX "judges_competition_id_discipline_idx" ON "judges"("competition_id", "discipline");

-- CreateIndex
CREATE INDEX "judge_assignments_competition_id_idx" ON "judge_assignments"("competition_id");

-- CreateIndex
CREATE INDEX "judge_assignments_judge_id_idx" ON "judge_assignments"("judge_id");

-- CreateIndex
CREATE INDEX "judge_assignments_arena_id_idx" ON "judge_assignments"("arena_id");

-- CreateIndex
CREATE INDEX "brackets_competition_id_idx" ON "brackets"("competition_id");

-- CreateIndex
CREATE INDEX "brackets_category_id_idx" ON "brackets"("category_id");

-- CreateIndex
CREATE INDEX "bracket_entries_bracket_id_pool_number_position_idx" ON "bracket_entries"("bracket_id", "pool_number", "position");

-- CreateIndex
CREATE UNIQUE INDEX "bracket_entries_bracket_id_registration_id_key" ON "bracket_entries"("bracket_id", "registration_id");

-- CreateIndex
CREATE INDEX "matches_arena_id_status_idx" ON "matches"("arena_id", "status");

-- CreateIndex
CREATE INDEX "matches_category_id_idx" ON "matches"("category_id");

-- CreateIndex
CREATE UNIQUE INDEX "matches_competition_id_number_key" ON "matches"("competition_id", "number");

-- CreateIndex
CREATE UNIQUE INDEX "match_rounds_match_id_round_number_key" ON "match_rounds"("match_id", "round_number");

-- CreateIndex
CREATE UNIQUE INDEX "score_events_client_event_id_key" ON "score_events"("client_event_id");

-- CreateIndex
CREATE UNIQUE INDEX "score_events_supersedes_id_key" ON "score_events"("supersedes_id");

-- CreateIndex
CREATE INDEX "score_events_match_id_received_at_idx" ON "score_events"("match_id", "received_at");

-- CreateIndex
CREATE UNIQUE INDEX "penalties_score_event_id_key" ON "penalties"("score_event_id");

-- CreateIndex
CREATE INDEX "penalties_match_id_idx" ON "penalties"("match_id");

-- CreateIndex
CREATE INDEX "taolu_performances_arena_id_status_idx" ON "taolu_performances"("arena_id", "status");

-- CreateIndex
CREATE INDEX "taolu_performances_competition_id_idx" ON "taolu_performances"("competition_id");

-- CreateIndex
CREATE UNIQUE INDEX "taolu_performances_category_id_registration_id_phase_key" ON "taolu_performances"("category_id", "registration_id", "phase");

-- CreateIndex
CREATE UNIQUE INDEX "judge_scores_client_event_id_key" ON "judge_scores"("client_event_id");

-- CreateIndex
CREATE UNIQUE INDEX "judge_scores_supersedes_id_key" ON "judge_scores"("supersedes_id");

-- CreateIndex
CREATE INDEX "judge_scores_performance_id_idx" ON "judge_scores"("performance_id");

-- CreateIndex
CREATE INDEX "judge_scores_judge_id_idx" ON "judge_scores"("judge_id");

-- CreateIndex
CREATE UNIQUE INDEX "score_components_judge_score_id_code_key" ON "score_components"("judge_score_id", "code");

-- CreateIndex
CREATE INDEX "deductions_performance_id_idx" ON "deductions"("performance_id");

-- CreateIndex
CREATE INDEX "rankings_competition_id_scope_version_idx" ON "rankings"("competition_id", "scope", "version");

-- CreateIndex
CREATE INDEX "rankings_category_id_idx" ON "rankings"("category_id");

-- CreateIndex
CREATE UNIQUE INDEX "result_revisions_entity_type_entity_id_revision_key" ON "result_revisions"("entity_type", "entity_id", "revision");

-- CreateIndex
CREATE UNIQUE INDEX "devices_token_hash_key" ON "devices"("token_hash");

-- CreateIndex
CREATE INDEX "devices_status_idx" ON "devices"("status");

-- CreateIndex
CREATE UNIQUE INDEX "pairing_sessions_token_hash_key" ON "pairing_sessions"("token_hash");

-- CreateIndex
CREATE INDEX "pairing_sessions_expires_at_idx" ON "pairing_sessions"("expires_at");

-- CreateIndex
CREATE UNIQUE INDEX "sync_events_client_event_id_key" ON "sync_events"("client_event_id");

-- CreateIndex
CREATE INDEX "sync_events_device_id_received_at_idx" ON "sync_events"("device_id", "received_at");

-- CreateIndex
CREATE INDEX "sync_events_status_idx" ON "sync_events"("status");

-- CreateIndex
CREATE INDEX "backups_started_at_idx" ON "backups"("started_at");

-- CreateIndex
CREATE UNIQUE INDEX "public_display_settings_access_token_hash_key" ON "public_display_settings"("access_token_hash");

-- CreateIndex
CREATE INDEX "public_display_settings_competition_id_idx" ON "public_display_settings"("competition_id");

-- AddForeignKey
ALTER TABLE "users" ADD CONSTRAINT "users_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "role_permissions" ADD CONSTRAINT "role_permissions_role_id_fkey" FOREIGN KEY ("role_id") REFERENCES "roles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "role_permissions" ADD CONSTRAINT "role_permissions_permission_id_fkey" FOREIGN KEY ("permission_id") REFERENCES "permissions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_roles" ADD CONSTRAINT "user_roles_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_roles" ADD CONSTRAINT "user_roles_role_id_fkey" FOREIGN KEY ("role_id") REFERENCES "roles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_roles" ADD CONSTRAINT "user_roles_competition_id_fkey" FOREIGN KEY ("competition_id") REFERENCES "competitions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_roles" ADD CONSTRAINT "user_roles_arena_id_fkey" FOREIGN KEY ("arena_id") REFERENCES "arenas"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_roles" ADD CONSTRAINT "user_roles_granted_by_id_fkey" FOREIGN KEY ("granted_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_device_id_fkey" FOREIGN KEY ("device_id") REFERENCES "devices"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "login_events" ADD CONSTRAINT "login_events_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_actor_user_id_fkey" FOREIGN KEY ("actor_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "clubs" ADD CONSTRAINT "clubs_federation_id_fkey" FOREIGN KEY ("federation_id") REFERENCES "federations"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rule_sets" ADD CONSTRAINT "rule_sets_federation_id_fkey" FOREIGN KEY ("federation_id") REFERENCES "federations"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rule_versions" ADD CONSTRAINT "rule_versions_rule_set_id_fkey" FOREIGN KEY ("rule_set_id") REFERENCES "rule_sets"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rule_versions" ADD CONSTRAINT "rule_versions_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rule_versions" ADD CONSTRAINT "rule_versions_validated_by_id_fkey" FOREIGN KEY ("validated_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "competitions" ADD CONSTRAINT "competitions_federation_id_fkey" FOREIGN KEY ("federation_id") REFERENCES "federations"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "competitions" ADD CONSTRAINT "competitions_taolu_rule_version_id_fkey" FOREIGN KEY ("taolu_rule_version_id") REFERENCES "rule_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "competitions" ADD CONSTRAINT "competitions_sanda_rule_version_id_fkey" FOREIGN KEY ("sanda_rule_version_id") REFERENCES "rule_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "competitions" ADD CONSTRAINT "competitions_duplicated_from_id_fkey" FOREIGN KEY ("duplicated_from_id") REFERENCES "competitions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "competitions" ADD CONSTRAINT "competitions_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "competition_settings" ADD CONSTRAINT "competition_settings_competition_id_fkey" FOREIGN KEY ("competition_id") REFERENCES "competitions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "age_categories" ADD CONSTRAINT "age_categories_competition_id_fkey" FOREIGN KEY ("competition_id") REFERENCES "competitions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "age_categories" ADD CONSTRAINT "age_categories_rule_version_id_fkey" FOREIGN KEY ("rule_version_id") REFERENCES "rule_versions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "weight_categories" ADD CONSTRAINT "weight_categories_competition_id_fkey" FOREIGN KEY ("competition_id") REFERENCES "competitions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "weight_categories" ADD CONSTRAINT "weight_categories_rule_version_id_fkey" FOREIGN KEY ("rule_version_id") REFERENCES "rule_versions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "weight_categories" ADD CONSTRAINT "weight_categories_age_category_id_fkey" FOREIGN KEY ("age_category_id") REFERENCES "age_categories"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "categories" ADD CONSTRAINT "categories_competition_id_fkey" FOREIGN KEY ("competition_id") REFERENCES "competitions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "categories" ADD CONSTRAINT "categories_age_category_id_fkey" FOREIGN KEY ("age_category_id") REFERENCES "age_categories"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "categories" ADD CONSTRAINT "categories_weight_category_id_fkey" FOREIGN KEY ("weight_category_id") REFERENCES "weight_categories"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "athletes" ADD CONSTRAINT "athletes_club_id_fkey" FOREIGN KEY ("club_id") REFERENCES "clubs"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "athletes" ADD CONSTRAINT "athletes_federation_id_fkey" FOREIGN KEY ("federation_id") REFERENCES "federations"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "athlete_documents" ADD CONSTRAINT "athlete_documents_athlete_id_fkey" FOREIGN KEY ("athlete_id") REFERENCES "athletes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "athlete_documents" ADD CONSTRAINT "athlete_documents_uploaded_by_id_fkey" FOREIGN KEY ("uploaded_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "registrations" ADD CONSTRAINT "registrations_competition_id_fkey" FOREIGN KEY ("competition_id") REFERENCES "competitions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "registrations" ADD CONSTRAINT "registrations_athlete_id_fkey" FOREIGN KEY ("athlete_id") REFERENCES "athletes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "registrations" ADD CONSTRAINT "registrations_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "categories"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "registrations" ADD CONSTRAINT "registrations_club_id_fkey" FOREIGN KEY ("club_id") REFERENCES "clubs"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "registrations" ADD CONSTRAINT "registrations_registered_by_id_fkey" FOREIGN KEY ("registered_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "registrations" ADD CONSTRAINT "registrations_validated_by_id_fkey" FOREIGN KEY ("validated_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "weigh_ins" ADD CONSTRAINT "weigh_ins_competition_id_fkey" FOREIGN KEY ("competition_id") REFERENCES "competitions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "weigh_ins" ADD CONSTRAINT "weigh_ins_registration_id_fkey" FOREIGN KEY ("registration_id") REFERENCES "registrations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "weigh_ins" ADD CONSTRAINT "weigh_ins_athlete_id_fkey" FOREIGN KEY ("athlete_id") REFERENCES "athletes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "weigh_ins" ADD CONSTRAINT "weigh_ins_officer_id_fkey" FOREIGN KEY ("officer_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "weigh_ins" ADD CONSTRAINT "weigh_ins_reweigh_authorized_by_id_fkey" FOREIGN KEY ("reweigh_authorized_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "weigh_ins" ADD CONSTRAINT "weigh_ins_planned_weight_category_id_fkey" FOREIGN KEY ("planned_weight_category_id") REFERENCES "weight_categories"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "weigh_ins" ADD CONSTRAINT "weigh_ins_validated_weight_category_id_fkey" FOREIGN KEY ("validated_weight_category_id") REFERENCES "weight_categories"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "arenas" ADD CONSTRAINT "arenas_competition_id_fkey" FOREIGN KEY ("competition_id") REFERENCES "competitions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "arena_assignments" ADD CONSTRAINT "arena_assignments_arena_id_fkey" FOREIGN KEY ("arena_id") REFERENCES "arenas"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "arena_assignments" ADD CONSTRAINT "arena_assignments_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "referees" ADD CONSTRAINT "referees_competition_id_fkey" FOREIGN KEY ("competition_id") REFERENCES "competitions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "referees" ADD CONSTRAINT "referees_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "referees" ADD CONSTRAINT "referees_federation_id_fkey" FOREIGN KEY ("federation_id") REFERENCES "federations"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "judges" ADD CONSTRAINT "judges_competition_id_fkey" FOREIGN KEY ("competition_id") REFERENCES "competitions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "judges" ADD CONSTRAINT "judges_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "judges" ADD CONSTRAINT "judges_federation_id_fkey" FOREIGN KEY ("federation_id") REFERENCES "federations"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "judge_assignments" ADD CONSTRAINT "judge_assignments_competition_id_fkey" FOREIGN KEY ("competition_id") REFERENCES "competitions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "judge_assignments" ADD CONSTRAINT "judge_assignments_judge_id_fkey" FOREIGN KEY ("judge_id") REFERENCES "judges"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "judge_assignments" ADD CONSTRAINT "judge_assignments_arena_id_fkey" FOREIGN KEY ("arena_id") REFERENCES "arenas"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "judge_assignments" ADD CONSTRAINT "judge_assignments_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "categories"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "judge_assignments" ADD CONSTRAINT "judge_assignments_match_id_fkey" FOREIGN KEY ("match_id") REFERENCES "matches"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "brackets" ADD CONSTRAINT "brackets_competition_id_fkey" FOREIGN KEY ("competition_id") REFERENCES "competitions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "brackets" ADD CONSTRAINT "brackets_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "brackets" ADD CONSTRAINT "brackets_drawn_by_id_fkey" FOREIGN KEY ("drawn_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bracket_entries" ADD CONSTRAINT "bracket_entries_bracket_id_fkey" FOREIGN KEY ("bracket_id") REFERENCES "brackets"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bracket_entries" ADD CONSTRAINT "bracket_entries_registration_id_fkey" FOREIGN KEY ("registration_id") REFERENCES "registrations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "matches" ADD CONSTRAINT "matches_competition_id_fkey" FOREIGN KEY ("competition_id") REFERENCES "competitions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "matches" ADD CONSTRAINT "matches_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "matches" ADD CONSTRAINT "matches_bracket_id_fkey" FOREIGN KEY ("bracket_id") REFERENCES "brackets"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "matches" ADD CONSTRAINT "matches_arena_id_fkey" FOREIGN KEY ("arena_id") REFERENCES "arenas"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "matches" ADD CONSTRAINT "matches_rule_version_id_fkey" FOREIGN KEY ("rule_version_id") REFERENCES "rule_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "matches" ADD CONSTRAINT "matches_red_registration_id_fkey" FOREIGN KEY ("red_registration_id") REFERENCES "registrations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "matches" ADD CONSTRAINT "matches_blue_registration_id_fkey" FOREIGN KEY ("blue_registration_id") REFERENCES "registrations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "matches" ADD CONSTRAINT "matches_result_validated_by_id_fkey" FOREIGN KEY ("result_validated_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "matches" ADD CONSTRAINT "matches_next_match_id_fkey" FOREIGN KEY ("next_match_id") REFERENCES "matches"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "match_rounds" ADD CONSTRAINT "match_rounds_match_id_fkey" FOREIGN KEY ("match_id") REFERENCES "matches"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "score_events" ADD CONSTRAINT "score_events_match_id_fkey" FOREIGN KEY ("match_id") REFERENCES "matches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "score_events" ADD CONSTRAINT "score_events_device_id_fkey" FOREIGN KEY ("device_id") REFERENCES "devices"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "score_events" ADD CONSTRAINT "score_events_author_user_id_fkey" FOREIGN KEY ("author_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "score_events" ADD CONSTRAINT "score_events_validated_by_id_fkey" FOREIGN KEY ("validated_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "score_events" ADD CONSTRAINT "score_events_supersedes_id_fkey" FOREIGN KEY ("supersedes_id") REFERENCES "score_events"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "penalties" ADD CONSTRAINT "penalties_match_id_fkey" FOREIGN KEY ("match_id") REFERENCES "matches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "penalties" ADD CONSTRAINT "penalties_score_event_id_fkey" FOREIGN KEY ("score_event_id") REFERENCES "score_events"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "penalties" ADD CONSTRAINT "penalties_issued_by_id_fkey" FOREIGN KEY ("issued_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "taolu_performances" ADD CONSTRAINT "taolu_performances_competition_id_fkey" FOREIGN KEY ("competition_id") REFERENCES "competitions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "taolu_performances" ADD CONSTRAINT "taolu_performances_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "taolu_performances" ADD CONSTRAINT "taolu_performances_registration_id_fkey" FOREIGN KEY ("registration_id") REFERENCES "registrations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "taolu_performances" ADD CONSTRAINT "taolu_performances_arena_id_fkey" FOREIGN KEY ("arena_id") REFERENCES "arenas"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "taolu_performances" ADD CONSTRAINT "taolu_performances_rule_version_id_fkey" FOREIGN KEY ("rule_version_id") REFERENCES "rule_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "taolu_performances" ADD CONSTRAINT "taolu_performances_validated_by_id_fkey" FOREIGN KEY ("validated_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "judge_scores" ADD CONSTRAINT "judge_scores_performance_id_fkey" FOREIGN KEY ("performance_id") REFERENCES "taolu_performances"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "judge_scores" ADD CONSTRAINT "judge_scores_judge_id_fkey" FOREIGN KEY ("judge_id") REFERENCES "judges"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "judge_scores" ADD CONSTRAINT "judge_scores_judge_assignment_id_fkey" FOREIGN KEY ("judge_assignment_id") REFERENCES "judge_assignments"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "judge_scores" ADD CONSTRAINT "judge_scores_device_id_fkey" FOREIGN KEY ("device_id") REFERENCES "devices"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "judge_scores" ADD CONSTRAINT "judge_scores_supersedes_id_fkey" FOREIGN KEY ("supersedes_id") REFERENCES "judge_scores"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "score_components" ADD CONSTRAINT "score_components_judge_score_id_fkey" FOREIGN KEY ("judge_score_id") REFERENCES "judge_scores"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "deductions" ADD CONSTRAINT "deductions_performance_id_fkey" FOREIGN KEY ("performance_id") REFERENCES "taolu_performances"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "deductions" ADD CONSTRAINT "deductions_judge_score_id_fkey" FOREIGN KEY ("judge_score_id") REFERENCES "judge_scores"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "deductions" ADD CONSTRAINT "deductions_applied_by_id_fkey" FOREIGN KEY ("applied_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rankings" ADD CONSTRAINT "rankings_competition_id_fkey" FOREIGN KEY ("competition_id") REFERENCES "competitions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rankings" ADD CONSTRAINT "rankings_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "categories"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rankings" ADD CONSTRAINT "rankings_club_id_fkey" FOREIGN KEY ("club_id") REFERENCES "clubs"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rankings" ADD CONSTRAINT "rankings_registration_id_fkey" FOREIGN KEY ("registration_id") REFERENCES "registrations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "result_revisions" ADD CONSTRAINT "result_revisions_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "devices" ADD CONSTRAINT "devices_competition_id_fkey" FOREIGN KEY ("competition_id") REFERENCES "competitions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "devices" ADD CONSTRAINT "devices_arena_id_fkey" FOREIGN KEY ("arena_id") REFERENCES "arenas"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "devices" ADD CONSTRAINT "devices_pairing_session_id_fkey" FOREIGN KEY ("pairing_session_id") REFERENCES "pairing_sessions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "devices" ADD CONSTRAINT "devices_authorized_by_id_fkey" FOREIGN KEY ("authorized_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "devices" ADD CONSTRAINT "devices_revoked_by_id_fkey" FOREIGN KEY ("revoked_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pairing_sessions" ADD CONSTRAINT "pairing_sessions_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pairing_sessions" ADD CONSTRAINT "pairing_sessions_competition_id_fkey" FOREIGN KEY ("competition_id") REFERENCES "competitions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pairing_sessions" ADD CONSTRAINT "pairing_sessions_arena_id_fkey" FOREIGN KEY ("arena_id") REFERENCES "arenas"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sync_events" ADD CONSTRAINT "sync_events_device_id_fkey" FOREIGN KEY ("device_id") REFERENCES "devices"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sync_events" ADD CONSTRAINT "sync_events_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "backups" ADD CONSTRAINT "backups_competition_id_fkey" FOREIGN KEY ("competition_id") REFERENCES "competitions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "backups" ADD CONSTRAINT "backups_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public_display_settings" ADD CONSTRAINT "public_display_settings_competition_id_fkey" FOREIGN KEY ("competition_id") REFERENCES "competitions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public_display_settings" ADD CONSTRAINT "public_display_settings_arena_id_fkey" FOREIGN KEY ("arena_id") REFERENCES "arenas"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public_display_settings" ADD CONSTRAINT "public_display_settings_device_id_fkey" FOREIGN KEY ("device_id") REFERENCES "devices"("id") ON DELETE SET NULL ON UPDATE CASCADE;

