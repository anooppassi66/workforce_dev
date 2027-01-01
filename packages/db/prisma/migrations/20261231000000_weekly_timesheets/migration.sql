-- CreateEnum
CREATE TYPE "WeeklyTimesheetStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');

-- CreateTable
CREATE TABLE "weekly_timesheets" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "employee_id" TEXT NOT NULL,
    "submitted_by" TEXT NOT NULL,
    "week_start" DATE NOT NULL,
    "hours" JSONB NOT NULL,
    "total_hours" DECIMAL(5,2) NOT NULL,
    "notes" TEXT,
    "report_name" TEXT NOT NULL,
    "report_path" TEXT NOT NULL,
    "timesheet_name" TEXT,
    "timesheet_path" TEXT,
    "status" "WeeklyTimesheetStatus" NOT NULL DEFAULT 'PENDING',
    "submitted_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reviewed_by" TEXT,
    "reviewed_at" TIMESTAMP(3),
    "review_comment" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "weekly_timesheets_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "weekly_timesheets_tenant_id_status_idx" ON "weekly_timesheets"("tenant_id", "status");

-- CreateIndex
CREATE INDEX "weekly_timesheets_tenant_id_week_start_idx" ON "weekly_timesheets"("tenant_id", "week_start");

-- CreateIndex
CREATE UNIQUE INDEX "weekly_timesheets_employee_id_week_start_key" ON "weekly_timesheets"("employee_id", "week_start");

-- AddForeignKey
ALTER TABLE "weekly_timesheets" ADD CONSTRAINT "weekly_timesheets_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "weekly_timesheets" ADD CONSTRAINT "weekly_timesheets_employee_id_fkey" FOREIGN KEY ("employee_id") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
