const std = @import("std");
const t = std.testing;
const c = @import("root.zig");
const Arg = c.Arg;

const Host = struct {
    log: [256]u8 = undefined,
    used: usize = 0,
    reject: bool = false,

    fn emit(self: *Host, comptime fmt: []const u8, args: anytype) !void {
        const bytes = try std.fmt.bufPrint(self.log[self.used..], fmt, args);
        self.used += bytes.len;
    }

    fn expect(self: *Host, expected: []const u8) !void {
        try t.expectEqualStrings(expected, self.log[0..self.used]);
    }

    pub fn element(self: *Host, name: []const u8) !usize {
        try self.emit("new({s})", .{name});
        return 1;
    }

    pub fn text(self: *Host, s: []const u8) !usize {
        try self.emit("text({s})", .{s});
        return 2;
    }

    pub fn attribute(self: *Host, parent: usize, name: []const u8, s: []const u8) !void {
        try self.emit("attr({d},{s},{s})", .{ parent, name, s });
    }

    pub fn property(self: *Host, parent: usize, name: []const u8, value: usize) !void {
        try self.emit("prop({d},{s},{d})", .{ parent, name, value });
    }

    pub fn append(self: *Host, parent: usize, child: usize) !void {
        if (self.reject) return error.WrongDocument;
        try self.emit("add({d},{d})", .{ parent, child });
    }
};

test "strings, opaque properties and omitted values precede children" {
    var host: Host = .{};
    const id = try c.create(&host, .{ .tag = "label" }, &.{
        .{ .attrs = &.{
            .{ .name = "class", .value = .{ .text = "" } },
            .{ .name = "ignored" },
            .{ .name = "onclick", .value = .{ .property = 0 } },
        } },
        .{ .text = "Name: " },
        .{ .node = 43 },
    });
    try t.expectEqual(@as(usize, 1), id);
    try host.expect("new(label)attr(1,class,)prop(1,onclick,0)text(Name: )add(1,2)add(1,43)");
}

test "reuse a node without constructing a replacement" {
    var host: Host = .{};
    const id = try c.create(&host, .{ .node = 0 }, &.{});
    try t.expectEqual(@as(usize, 0), id);
    try host.expect("");
}

test "nested children retain literal markup, empty text and repeated identities" {
    var host: Host = .{};
    _ = try c.create(&host, .{ .node = 6 }, &.{
        .{ .list = &.{
            .{ .node = 3 },
            .omit,
            .{ .list = &.{.{ .text = "<雪>" }} },
            .{ .list = &.{} },
            .{ .text = "" },
        } },
        .{ .node = 3 },
    });
    try host.expect("add(6,3)text(<雪>)add(6,2)text()add(6,2)add(6,3)");
}

test "attributes after an omitted child or inside an array are invalid" {
    var host: Host = .{};
    const attrs: Arg = .{ .attrs = &.{} };
    try t.expectError(error.UnsupportedChild, c.create(&host, .{ .node = 5 }, &.{ .omit, attrs }));
    try t.expectError(error.UnsupportedChild, c.create(&host, .{ .node = 5 }, &.{.{ .list = &.{attrs} }}));
    try host.expect("");
}

test "partial changes survive a later invalid child" {
    var host: Host = .{};
    try t.expectError(error.UnsupportedChild, c.create(&host, .{ .node = 7 }, &.{
        .{ .node = 3 }, .{ .attrs = &.{} }, .{ .node = 4 },
    }));
    try host.expect("add(7,3)");
}

test "host failure stops traversal at the first error" {
    var host: Host = .{ .reject = true };
    try t.expectError(error.WrongDocument, c.create(&host, .{ .node = 1 }, &.{
        .{ .text = "first" }, .{ .text = "second" },
    }));
    try host.expect("text(first)");
}

test "depth counts child arrays and excludes the argument list" {
    var host: Host = .{};
    var tree: [c.max_depth + 2]Arg = undefined;
    tree[0] = .{ .node = 8 };
    for (1..tree.len) |i| tree[i] = .{ .list = tree[i - 1 .. i] };
    _ = try c.create(&host, .{ .node = 1 }, tree[c.max_depth..][0..1]);
    try t.expectError(error.NestingTooDeep, c.create(&host, .{ .node = 1 }, tree[c.max_depth + 1 ..]));
    try host.expect("add(1,8)");
}
