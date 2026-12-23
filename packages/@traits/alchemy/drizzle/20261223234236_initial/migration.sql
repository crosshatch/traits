CREATE TABLE IF NOT EXISTS `models` (
	`id` integer PRIMARY KEY AUTOINCREMENT,
	`provider` text NOT NULL,
	`model` text NOT NULL,
	CONSTRAINT `models_provider_model_unique` UNIQUE(`provider`,`model`)
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `assessments` (
	`id` integer PRIMARY KEY AUTOINCREMENT,
	`path` text NOT NULL,
	`traitPath` text NOT NULL,
	`model` integer NOT NULL,
	`fileDigest` text NOT NULL,
	`criteriaDigest` text NOT NULL,
	`complete` integer NOT NULL,
	CONSTRAINT `fk_assessments_model_models_id_fk` FOREIGN KEY (`model`) REFERENCES `models`(`id`) ON DELETE CASCADE,
	CONSTRAINT `assessments_path_traitPath_model_fileDigest_criteriaDigest_unique` UNIQUE(`path`,`traitPath`,`model`,`fileDigest`,`criteriaDigest`)
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `segments` (
	`id` integer PRIMARY KEY AUTOINCREMENT,
	`assessment` integer NOT NULL,
	`startLine` integer,
	`startColumn` integer,
	`endLine` integer,
	`endColumn` integer,
	`compliantProbability` real NOT NULL,
	`violationProbability` real NOT NULL,
	`notApplicableProbability` real NOT NULL,
	`dismissed` text,
	CONSTRAINT `fk_segments_assessment_assessments_id_fk` FOREIGN KEY (`assessment`) REFERENCES `assessments`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `segments_by_location` ON `segments` (`assessment`,`startLine`,`startColumn`,`endLine`,`endColumn`);