"""House rule: classes are data. Behaviour lives in module-level functions.

A class must be a data shape (pydantic/SQLModel model, dataclass, Enum,
TypedDict, NamedTuple, Protocol, Exception, or a subclass of a data shape
defined here) and may only carry methods that serve data-model semantics:
dunders, properties, validators, serializers.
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


def data_classes(trees: list[ast.Module]) -> set[str]:
    """Every data shape's name, the ones defined here included (a subclass of one is one)."""
    known = set(DATA_BASES)
    classes = [n for t in trees for n in ast.walk(t) if isinstance(n, ast.ClassDef)]
    grew = True
    while grew:
        grew = False
        for cls in classes:
            data = {name_of(b) for b in cls.bases} & known or {
                name_of(d) for d in cls.decorator_list
            } & DATA_DECORATORS
            if data and cls.name not in known:
                known.add(cls.name)
                grew = True
    return known


def violations(tree: ast.Module, path: Path, data: set[str] = DATA_BASES) -> list[str]:
    out = []
    for cls in (n for n in ast.walk(tree) if isinstance(n, ast.ClassDef)):
        bases = {name_of(b) for b in cls.bases}
        decorators = {name_of(d) for d in cls.decorator_list}
        if not (bases & data or decorators & DATA_DECORATORS):
            out.append(f"{path}:{cls.lineno} class {cls.name} is not a data shape")
        for fn in cls.body:
            if not isinstance(fn, ast.FunctionDef | ast.AsyncFunctionDef):
                continue
            dunder = fn.name.startswith("__") and fn.name.endswith("__")
            if not dunder and not {name_of(d) for d in fn.decorator_list} & METHOD_DECORATORS:
                out.append(f"{path}:{fn.lineno} {cls.name}.{fn.name} is behaviour")
    return out


def test_classes_are_data() -> None:
    paths = sorted(SRC.rglob("*.py"))
    trees = [ast.parse(p.read_text()) for p in paths]
    data = data_classes(trees)
    found = [
        v
        for path, tree in zip(paths, trees, strict=True)
        for v in violations(tree, path.relative_to(SRC.parent), data)
    ]
    assert not found, "\n".join(found)


def test_checker_catches_behaviour() -> None:
    bad = ast.parse("class Svc:\n    def run(self): ...\n")
    assert len(violations(bad, Path("x.py"))) == 2


def test_a_subclass_of_a_data_shape_is_one() -> None:
    tree = ast.parse(
        "class A(BaseModel):\n    x: int\n"
        "class B(A):\n    y: int\n"
        "class Svc:\n    pass\n"
        "class C(Svc):\n    pass\n"
    )
    found = violations(tree, Path("x.py"), data_classes([tree]))
    assert found == ["x.py:5 class Svc is not a data shape", "x.py:7 class C is not a data shape"]
