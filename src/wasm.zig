//! All handles are indices in the current synchronous call. No JS object or
//! string enters linear memory. Index zero means there is no next entry.
const core = @import("root.zig");
const Ref = usize;

extern "dom" fn isText(id: Ref) bool;
extern "dom" fn isEmpty(id: Ref) bool;
extern "dom" fn isNode(id: Ref) bool;
extern "dom" fn isArray(id: Ref) bool;
extern "dom" fn isObject(id: Ref) bool;
extern "dom" fn item(id: Ref, index: usize) Ref;
extern "dom" fn keys(id: Ref) Ref;
extern "dom" fn nextKey(iterator: Ref) Ref;
extern "dom" fn get(id: Ref, key: Ref) Ref;
extern "dom" fn newElement(tag: Ref) Ref;
extern "dom" fn newText(value: Ref) Ref;
extern "dom" fn setAttribute(parent: Ref, key: Ref, value: Ref) void;
extern "dom" fn setProperty(parent: Ref, key: Ref, value: Ref) void;
extern "dom" fn appendChild(parent: Ref, child: Ref) void;
extern "dom" fn unsupported(id: Ref) void;

const Entry = struct {
    name: Ref,
    value: union(enum) { omit, text: Ref, property: Ref },
};

const Properties = struct {
    owner: Ref,
    iterator: Ref,

    pub fn next(self: *Properties) ?Entry {
        const name = nextKey(self.iterator);
        if (name == 0) return null;
        const value = get(self.owner, name);
        return .{
            .name = name,
            .value = if (isText(value)) .{ .text = value } else if (isEmpty(value)) .omit else .{ .property = value },
        };
    }
};

const Value = struct {
    id: Ref,

    pub fn at(self: Value, index: usize) ?Value {
        const id = item(self.id, index);
        return if (id == 0) null else .{ .id = id };
    }

    pub fn properties(self: Value) ?Properties {
        if (!isObject(self.id) or isNode(self.id) or isArray(self.id)) return null;
        return .{ .owner = self.id, .iterator = keys(self.id) };
    }

    pub fn unpack(self: Value) core.Child(Value, Ref) {
        if (isText(self.id)) return .{ .text = self.id };
        if (isEmpty(self.id)) return .omit;
        if (isNode(self.id)) return .{ .node = self.id };
        if (isArray(self.id)) return .{ .list = self };
        unsupported(self.id);
        return .invalid;
    }
};

const Dom = struct {
    pub fn attribute(_: Dom, parent: Ref, key: Ref, value: Ref) !void {
        setAttribute(parent, key, value);
    }
    pub fn property(_: Dom, parent: Ref, key: Ref, value: Ref) !void {
        setProperty(parent, key, value);
    }
    pub fn append(_: Dom, parent: Ref, child: Ref) !void {
        appendChild(parent, child);
    }
    pub fn text(_: Dom, value: Ref) !Ref {
        return newText(value);
    }
};

export fn create(target: Ref, args: Ref) Ref {
    const parent = if (isText(target)) newElement(target) else target;
    core.populate(Dom{}, parent, Value{ .id = args }) catch return 0;
    return parent;
}
