-- AlterEnum
ALTER TYPE "BackupType" ADD VALUE 'IMPORTED';

-- AlterTable
ALTER TABLE "backups" ADD COLUMN     "app_version" VARCHAR(40),
ADD COLUMN     "competition_name" VARCHAR(200),
ADD COLUMN     "copied_to" VARCHAR(700),
ADD COLUMN     "copy_error" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "backups_directory_file_name_key" ON "backups"("directory", "file_name");

