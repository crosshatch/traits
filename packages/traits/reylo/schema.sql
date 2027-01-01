CREATE TABLE `locks` (
	`key` text PRIMARY KEY,
	`holder` text NOT NULL,
	`pid` integer NOT NULL
);

CREATE TABLE `models` (
	`id` integer PRIMARY KEY AUTOINCREMENT,
	`provider` text NOT NULL,
	`model` text NOT NULL,
	CONSTRAINT `models_provider_model_unique` UNIQUE(`provider`,`model`)
);

CREATE TABLE `assessments` (
	`id` integer PRIMARY KEY AUTOINCREMENT,
	`path` text NOT NULL,
	`model` integer NOT NULL,
	`fileDigest` text NOT NULL,
	`criteriaDigest` text NOT NULL,
	`complete` integer NOT NULL CHECK (`complete` IN (0, 1)),
	`baselined` integer DEFAULT false NOT NULL CHECK (`baselined` IN (0, 1)),
	CONSTRAINT `fk_assessments_model_models_id_fk` FOREIGN KEY (`model`) REFERENCES `models`(`id`) ON DELETE CASCADE,
	CONSTRAINT `assessments_path_model_fileDigest_criteriaDigest_unique` UNIQUE(`path`,`model`,`fileDigest`,`criteriaDigest`)
);

CREATE TABLE `comparisons` (
	`id` integer PRIMARY KEY AUTOINCREMENT,
	`model` integer NOT NULL,
	`first` text NOT NULL,
	`second` text NOT NULL,
	`relation` text NOT NULL CHECK (`relation` IN ('duplicate', 'contradiction', 'overlap', 'distinct')),
	`probability` real NOT NULL CHECK (`probability` BETWEEN 0 AND 1),
	`dismissed` text,
	CONSTRAINT `fk_comparisons_model_models_id_fk` FOREIGN KEY (`model`) REFERENCES `models`(`id`) ON DELETE CASCADE,
	CONSTRAINT `comparisons_model_first_second_unique` UNIQUE(`model`,`first`,`second`)
);

CREATE TABLE `segments` (
	`id` integer PRIMARY KEY AUTOINCREMENT,
	`assessment` integer NOT NULL,
	`startLine` integer,
	`startColumn` integer,
	`endLine` integer,
	`endColumn` integer,
	`conformingProbability` real NOT NULL CHECK (`conformingProbability` BETWEEN 0 AND 1),
	`violatingProbability` real NOT NULL CHECK (`violatingProbability` BETWEEN 0 AND 1),
	`notApplicableProbability` real NOT NULL CHECK (`notApplicableProbability` BETWEEN 0 AND 1),
	`dismissed` text,
	CONSTRAINT `fk_segments_assessment_assessments_id_fk` FOREIGN KEY (`assessment`) REFERENCES `assessments`(`id`) ON DELETE CASCADE,
	CONSTRAINT `segments_whole_file_or_located` CHECK (
		(`startLine` IS NULL) = (`startColumn` IS NULL)
		AND (`startLine` IS NULL) = (`endLine` IS NULL)
		AND (`startLine` IS NULL) = (`endColumn` IS NULL)
	)
);

CREATE TABLE `settings` (
	`id` integer PRIMARY KEY CHECK (`id` = 1),
	`disabled` integer DEFAULT false NOT NULL CHECK (`disabled` IN (0, 1))
);

CREATE UNIQUE INDEX `segments_by_location` ON `segments` (`assessment`,`startLine`,`startColumn`,`endLine`,`endColumn`);

CREATE UNIQUE INDEX `segments_whole_file` ON `segments` (`assessment`) WHERE `startLine` IS NULL;

CREATE INDEX `assessments_by_model` ON `assessments` (`model`);
