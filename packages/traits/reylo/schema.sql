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

CREATE TABLE `segments` (
	`id` integer PRIMARY KEY AUTOINCREMENT,
	`path` text NOT NULL,
	`digest` text NOT NULL,
	CONSTRAINT `segments_path_digest_unique` UNIQUE(`path`,`digest`)
);

CREATE TABLE `criteria` (
	`id` integer PRIMARY KEY AUTOINCREMENT,
	`digest` text NOT NULL,
	CONSTRAINT `criteria_digest_unique` UNIQUE(`digest`)
);

CREATE TABLE `decisions` (
	`id` integer PRIMARY KEY AUTOINCREMENT,
	`segment` integer NOT NULL,
	`criteria` integer NOT NULL,
	`model` integer NOT NULL,
	`conformingProbability` real NOT NULL CHECK (`conformingProbability` BETWEEN 0 AND 1),
	`violatingProbability` real NOT NULL CHECK (`violatingProbability` BETWEEN 0 AND 1),
	`notApplicableProbability` real NOT NULL CHECK (`notApplicableProbability` BETWEEN 0 AND 1),
	CONSTRAINT `decisions_positive_total` CHECK (`conformingProbability` + `violatingProbability` + `notApplicableProbability` > 0),
	CONSTRAINT `fk_decisions_segment_segments_id_fk` FOREIGN KEY (`segment`) REFERENCES `segments`(`id`) ON DELETE CASCADE,
	CONSTRAINT `fk_decisions_criteria_criteria_id_fk` FOREIGN KEY (`criteria`) REFERENCES `criteria`(`id`) ON DELETE CASCADE,
	CONSTRAINT `fk_decisions_model_models_id_fk` FOREIGN KEY (`model`) REFERENCES `models`(`id`) ON DELETE CASCADE,
	CONSTRAINT `decisions_segment_criteria_model_unique` UNIQUE(`segment`,`criteria`,`model`)
);

CREATE TABLE `overrides` (
	`id` integer PRIMARY KEY AUTOINCREMENT,
	`segment` integer NOT NULL,
	`criteria` integer NOT NULL,
	`reason` text,
	CONSTRAINT `fk_overrides_segment_segments_id_fk` FOREIGN KEY (`segment`) REFERENCES `segments`(`id`) ON DELETE CASCADE,
	CONSTRAINT `fk_overrides_criteria_criteria_id_fk` FOREIGN KEY (`criteria`) REFERENCES `criteria`(`id`) ON DELETE CASCADE,
	CONSTRAINT `overrides_segment_criteria_unique` UNIQUE(`segment`,`criteria`)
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

CREATE TABLE `settings` (
	`id` integer PRIMARY KEY CHECK (`id` = 1),
	`disabled` integer DEFAULT false NOT NULL CHECK (`disabled` IN (0, 1))
);

CREATE INDEX `decisions_by_criteria` ON `decisions` (`criteria`);

CREATE INDEX `decisions_by_model` ON `decisions` (`model`);

CREATE INDEX `overrides_by_criteria` ON `overrides` (`criteria`);

CREATE TABLE `segmentBoundaries` (
	`path` text PRIMARY KEY,
	`digest` text NOT NULL,
	`version` integer NOT NULL,
	`maxTokens` integer NOT NULL,
	`overlapTokens` integer NOT NULL,
	`ranges` text NOT NULL
);
