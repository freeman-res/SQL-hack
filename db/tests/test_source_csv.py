"""Check the organizer CSV against the explicit import mapping, without PostgreSQL."""
import ast
import csv
import json
import re
import unittest
from collections import Counter
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
FILES = {
    "flights": "01_оперативные_рапорты.csv",
    "observations": "02_результаты_дешифровки.csv",
    "tasks": "03_полевые_поручения.csv",
    "inspections": "04_акты_наземных_обходов.csv",
}


def source_rows(kind, config):
    with (ROOT / "data" / "raw" / FILES[kind]).open(encoding="utf-8-sig", newline="") as stream:
        reader = csv.DictReader(stream, delimiter=";")
        headers = set(reader.fieldnames or [])
        for column in config["columns"][kind].values():
            if column is not None and column not in headers:
                raise ValueError(f"{kind}: missing header {column}")
        for rule in config["derived"].get(kind, {}).values():
            if rule["column"] not in headers:
                raise ValueError(f"{kind}: missing derived header {rule['column']}")
        for raw in reader:
            row = {key: raw[column].strip() if column else None
                   for key, column in config["columns"][kind].items()}
            for key, rule in config["derived"].get(kind, {}).items():
                match = re.fullmatch(rule["pattern"], raw[rule["column"]])
                if match is None:
                    raise ValueError(f"{kind}: cannot extract {key} from {raw[rule['column']]}r")
                row[key] = match.group(rule["group"]).strip()
            yield row


class SourceCsvTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.config = json.loads((ROOT / "etl" / "mapping.source.json").read_text(encoding="utf-8"))
        cls.rows = {kind: list(source_rows(kind, cls.config)) for kind in FILES}

    def test_mapping_keys_are_accepted_by_loader(self):
        # Evaluate only the loader's constant assignments, without psycopg or a DB.
        tree = ast.parse((ROOT / "etl" / "load.py").read_text(encoding="utf-8"))
        definitions = [node for node in tree.body if isinstance(node, ast.Assign)
                       and any(isinstance(target, ast.Name) and target.id in ("REQUIRED", "FIELDS")
                               for target in node.targets)]
        constants = {}
        exec(compile(ast.Module(body=definitions, type_ignores=[]), "<loader fields>", "exec"), constants)
        for kind, mapping in self.config["columns"].items():
            self.assertFalse(set(mapping) - set(constants["FIELDS"][kind]), kind)
            provided = {key for key, header in mapping.items() if header}
            provided |= set(self.config["derived"].get(kind, {}))
            self.assertFalse(set(constants["REQUIRED"][kind]) - provided, kind)

    def test_counts_keys_and_relationships(self):
        flights, observations, tasks, inspections = (self.rows[k] for k in FILES)
        self.assertEqual([len(x) for x in (flights, observations, tasks, inspections)], [252, 1920, 410, 216])
        by_flight = {r["code"]: r for r in flights}
        self.assertEqual(len(by_flight), len(flights))
        image_fields = {}
        observation_basis = set()
        for row in observations:
            flight = by_flight[row["flight_code"]]
            self.assertEqual((row["field_name"], row["farm_name"], row["pilot_name"]),
                             (flight["field_name"], flight["farm_name"], flight["pilot_name"]))
            path = row["file_path"]
            self.assertEqual(image_fields.setdefault(path, row["flight_code"]), row["flight_code"])
            observation_basis.add((row["flight_code"], path, row["fragment_code"], row["issue_name"]))
        self.assertEqual(len(image_fields), 960)
        self.assertEqual(len({(r["file_path"], r["fragment_code"]) for r in observations}), 1920)
        self.assertEqual(len({r["code"] for r in tasks}), 410)
        for row in tasks:
            self.assertEqual(row["field_name"], by_flight[row["flight_code"]]["field_name"])
            self.assertIn((row["flight_code"], row["file_path"], row["fragment_code"], row["issue_name"]),
                          observation_basis)
        explicit = 0
        for row in inspections:
            if row["flight_code"] != "—":
                flight = by_flight[row["flight_code"]]
                self.assertEqual((row["field_name"], row["farm_name"]),
                                 (flight["field_name"], flight["farm_name"]))
                explicit += 1
        self.assertEqual((explicit, len(inspections) - explicit), (119, 97))

    def test_every_source_value_has_explicit_mapping(self):
        for kind, column, value_type in (("flights", "status", "flight_status"),
                                         ("observations", "quality", "quality"),
                                         ("observations", "control_priority", "control_priority"),
                                         ("tasks", "status", "task_status"),
                                         ("tasks", "priority", "priority")):
            self.assertFalse({r[column] for r in self.rows[kind]} - set(self.config["values"][value_type]))
        conclusions = Counter(r["issue_name"] for r in self.rows["observations"])
        self.assertEqual(sum(conclusions[v] for v in self.config["issue_types"]), 611)
        self.assertEqual(sum(conclusions[v] for v in self.config["normal_labels"]), 1309)
        self.assertEqual(set(conclusions), set(self.config["issue_types"]) | set(self.config["normal_labels"]))


if __name__ == "__main__":
    unittest.main()
