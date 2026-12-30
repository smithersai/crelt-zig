//! Create a node from a tag or reuse one by handle. Text and properties remain
//! distinct, even when a property refers to a node or an array.
pub const Handle = usize;
pub const max_depth = 128;

pub const Target = union(enum) { tag: []const u8, node: Handle };
pub const Attribute = struct {
    name: []const u8,
    value: union(enum) { omit, text: []const u8, property: Handle } = .omit,
};

/// Only the first argument may be an attribute list. Native callers provide
/// already enumerated own keys, in order. Input slices are borrowed for the call.
pub const Arg = union(enum) {
    omit,
    text: []const u8,
    node: Handle,
    attrs: []const Attribute,
    list: []const Arg,

    fn unpack(self: Arg) Child(Arg, []const u8) {
        return switch (self) {
            .text => |s| .{ .text = s },
            .node => |n| .{ .node = n },
            .list => .{ .list = self },
            .omit => .omit,
            .attrs => .invalid,
        };
    }

    fn at(self: Arg, i: usize) ?Arg {
        return if (i < self.list.len) self.list[i] else null;
    }

    fn properties(self: Arg) ?Attributes {
        return if (self == .attrs) .{ .rest = self.attrs } else null;
    }
};

const Attributes = struct {
    rest: []const Attribute,

    fn next(self: *Attributes) ?Attribute {
        if (self.rest.len == 0) return null;
        defer self.rest = self.rest[1..];
        return self.rest[0];
    }
};

/// The host owns all handles. The five host operations can return errors.
/// As in a live DOM, earlier changes are visible if a later operation fails.
pub fn create(dom: anytype, target: Target, args: []const Arg) !Handle {
    const parent = switch (target) {
        .tag => |name| try dom.element(name),
        .node => |id| id,
    };
    try populate(dom, parent, Arg{ .list = args });
    return parent;
}

// The browser implementation borrows opaque references in place of slices.
// Keeping the traversal generic avoids copying strings, callbacks or DOM nodes.
pub fn Child(comptime Value: type, comptime Text: type) type {
    return union(enum) { omit, invalid, text: Text, node: Handle, list: Value };
}

pub fn populate(dom: anytype, parent: Handle, args: anytype) anyerror!void {
    var i: usize = 0;
    if (args.at(0)) |first| {
        if (first.properties()) |entries| {
            var iter = entries;
            while (iter.next()) |entry| {
                switch (entry.value) {
                    .omit => {},
                    .text => |s| try dom.attribute(parent, entry.name, s),
                    .property => |id| try dom.property(parent, entry.name, id),
                }
            }
            i = 1;
        }
    }
    while (args.at(i)) |item| : (i += 1) try append(dom, parent, item, 0);
}

fn append(dom: anytype, parent: Handle, item: anytype, depth: usize) anyerror!void {
    switch (item.unpack()) {
        .omit => {},
        .invalid => return error.UnsupportedChild,
        .text => |s| try dom.append(parent, try dom.text(s)),
        .node => |id| try dom.append(parent, id),
        .list => |list| {
            if (depth == max_depth) return error.NestingTooDeep;
            var i: usize = 0;
            while (list.at(i)) |value| : (i += 1) try append(dom, parent, value, depth + 1);
        },
    }
}

test {
    _ = @import("tests.zig");
}
