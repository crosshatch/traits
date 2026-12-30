CREATE TABLE `assessments` (
	`id` integer PRIMARY KEY AUTOINCREMENT,
	`path` text NOT NULL,
	`model` integer NOT NULL,
	`fileDigest` text NOT NULL,
	`criteriaDigest` text NOT NULL,
	`complete` integer NOT NULL,
	`baselined` integer DEFAULT false NOT NULL,
	CONSTRAINT `fk_assessments_model_models_id_fk` FOREIGN KEY (`model`) REFERENCES `models`(`id`) ON DELETE CASCADE,
	CONSTRAINT `assessments_path_model_fileDigest_criteriaDigest_unique` UNIQUE(`path`,`model`,`fileDigest`,`criteriaDigest`)
);
--> statement-breakpoint
CREATE TABLE `comparisons` (
	`id` integer PRIMARY KEY AUTOINCREMENT,
	`model` integer NOT NULL,
	`first` text NOT NULL,
	`second` text NOT NULL,
	`relation` text NOT NULL,
	`probability` real NOT NULL,
	`dismissed` text,
	CONSTRAINT `fk_comparisons_model_models_id_fk` FOREIGN KEY (`model`) REFERENCES `models`(`id`) ON DELETE CASCADE,
	CONSTRAINT `comparisons_model_first_second_unique` UNIQUE(`model`,`first`,`second`)
);
--> statement-breakpoint
CREATE TABLE `locks` (
	`key` text PRIMARY KEY,
	`holder` text NOT NULL,
	`pid` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `models` (
	`id` integer PRIMARY KEY AUTOINCREMENT,
	`provider` text NOT NULL,
	`model` text NOT NULL,
	CONSTRAINT `models_provider_model_unique` UNIQUE(`provider`,`model`)
);
--> statement-breakpoint
CREATE TABLE `segments` (
	`id` integer PRIMARY KEY AUTOINCREMENT,
	`assessment` integer NOT NULL,
	`startLine` integer,
	`startColumn` integer,
	`endLine` integer,
	`endColumn` integer,
	`conformingProbability` real NOT NULL,
	`violatingProbability` real NOT NULL,
	`notApplicableProbability` real NOT NULL,
	`dismissed` text,
	CONSTRAINT `fk_segments_assessment_assessments_id_fk` FOREIGN KEY (`assessment`) REFERENCES `assessments`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `settings` (
	`id` integer PRIMARY KEY,
	`journal` integer DEFAULT false NOT NULL,
	`disabled` integer DEFAULT false NOT NULL
);
--> statement-breakpoint
CREATE INDEX `segments_by_location` ON `segments` (`assessment`,`startLine`,`startColumn`,`endLine`,`endColumn`);