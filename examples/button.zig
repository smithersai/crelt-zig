const std = @import("std");
const crelt = @import("crelt");

pub fn main(init: std.process.Init) !void {
    var trace = Trace{ .io = init.io };
    _ = try crelt.create(&trace, .{ .tag = "button" }, &.{
        .{ .attrs = &.{
            .{ .name = "type", .value = .{ .text = "button" } },
            .{ .name = "onclick", .value = .{ .property = 42 } },
        } },
        .{ .text = "Save" },
    });
}

// A tracing host assigns node IDs and prints the DOM calls a UI would make.
// Handle 42 denotes an existing listener owned by the application.
const Trace = struct {
    io: std.Io,
    next: usize = 1,

    fn log(self: Trace, comptime format: []const u8, args: anytype) !void {
        var buf: [256]u8 = undefined;
        const line = try std.fmt.bufPrint(&buf, format ++ "\n", args);
        try std.Io.File.stdout().writeStreamingAll(self.io, line);
    }

    pub fn element(self: *Trace, tag: []const u8) !usize {
        try self.log("element {s}", .{tag});
        defer self.next += 1;
        return self.next;
    }

    pub fn text(self: *Trace, value: []const u8) !usize {
        try self.log("text {s}", .{value});
        defer self.next += 1;
        return self.next;
    }

    pub fn attribute(self: *Trace, node: usize, name: []const u8, value: []const u8) !void {
        try self.log("attribute {d} {s} {s}", .{ node, name, value });
    }

    pub fn property(self: *Trace, node: usize, name: []const u8, handle: usize) !void {
        try self.log("property {d} {s} {d}", .{ node, name, handle });
    }

    pub fn append(self: *Trace, parent: usize, child: usize) !void {
        try self.log("append {d} {d}", .{ parent, child });
    }
};
