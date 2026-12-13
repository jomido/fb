"""House rule: classes are data. Behaviour lives in module-level functions.

A class must be a data shape (pydantic/SQLModel model, dataclass, Enum,
TypedDict, NamedTuple, Protocol, Exception) and may only carry methods that
serve data-model semantics: dunders, properties, validators, serializers.
"""

import ast
from pathlib import Path

SRC = Path(__file__).resolve().parent.parent / "src"

DATA_BASES = {
    "BaseModel", "SQLModel", "BaseSettings", "Enum", "StrEnum", "IntEnum",
    "TypedDict", "NamedTuple", "Protocol", "Exception",
}  # fmt: skip
DATA_DECORATORS = {"dataclass"}
METHOD_DECORATORS = {
    "property", "computed_field", "field_validator", "model_validator",
    "field_serializer", "model_serializer", "classmethod", "staticmethod",
}  # fmt: skip


def name_of(node: ast.expr) -> str:
    match node:
        case ast.Name(id=n) | ast.Attribute(attr=n):
            return n
        case ast.Call(func=f) | ast.Subscript(value=f):
            return name_of(f)
    return ""


def violations(tree: ast.Module, path: Path) -> list[str]:
    out = []
    for cls in (n for n in ast.walk(tree) if isinstance(n, ast.ClassDef)):
        bases = {name_of(b) for b in cls.bases}
        decorators = {name_of(d) for d in cls.decorator_list}
        if not (bases & DATA_BASES or decorators & DATA_DECORATORS):
            out.append(f"{path}:{cls.lineno} class {cls.name} is not a data shape")
        for fn in cls.body:
            if not isinstance(fn, ast.FunctionDef | ast.AsyncFunctionDef):
                continue
            dunder = fn.name.startswith("__") and fn.name.endswith("__")
            if not dunder and not {name_of(d) for d in fn.decorator_list} & METHOD_DECORATORS:
                out.append(f"{path}:{fn.lineno} {cls.name}.{fn.name} is behaviour")
    return out


def test_classes_are_data() -> None:
    found = [
        v
        for path in sorted(SRC.rglob("*.py"))
        for v in violations(ast.parse(path.read_text()), path.relative_to(SRC.parent))
    ]
    assert not found, "\n".join(found)


def test_checker_catches_behaviour() -> None:
    bad = ast.parse("class Svc:\n    def run(self): ...\n")
    assert len(violations(bad, Path("x.py"))) == 2
