CREATE TABLE new_decisions (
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
insert into new_decisions (`id`, `segment`, `criteria`, `model`, `conformingProbability`, `violatingProbability`, `notApplicableProbability`) select `id`, `segment`, `criteria`, `model`, `conformingProbability`, `violatingProbability`, `notApplicableProbability` from decisions;
delete from sqlite_sequence where name = 'new_decisions';
insert into sqlite_sequence (name, seq) select 'new_decisions', seq from sqlite_sequence where name = 'decisions';
drop table decisions;
alter table new_decisions rename to decisions;
CREATE INDEX `decisions_by_criteria` ON `decisions` (`criteria`);
CREATE INDEX `decisions_by_model` ON `decisions` (`model`);
