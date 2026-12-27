"use client";

import { useCallback, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "@/lib/i18n/provider";
import { useVirtualizer } from "@tanstack/react-virtual";
import * as stylex from "@stylexjs/stylex";
import { EmptyState } from "@/components/ui/empty-state";
import { Icon } from "@/components/ui/icon";
import { color, font, motion, shape, space, type } from "@/styles/tokens.stylex";

export type Column<Row> = {
  id: string;
  header: string;
  hint?: string;
  align?: "start" | "end";
  width?: string;
  render: (row: Row) => React.ReactNode;
  sortValue?: (row: Row) => number | string;
  text?: (row: Row) => number | string;
};

const OVERSCAN = 14;
const TABLE_MIN = 984;

const styles = stylex.create({
  frame: {
    height: shape.panelHeight,
    display: "grid",
    gridTemplateRows: "auto minmax(0, 1fr)",
    gridTemplateColumns: "minmax(0, 1fr)",
    borderRadius: shape.radiusL,
    borderWidth: shape.hairline,
    borderStyle: "solid",
    borderColor: color.line,
    backgroundColor: color.surfaceRaised,
    overflow: "hidden"
  },
  sort: {
    display: "flex",
    gap: space.s3,
    padding: space.s3,
    alignItems: "center",
    backgroundColor: color.surfaceSunken,
    borderBlockEndWidth: shape.hairline,
    borderBlockEndStyle: "solid",
    borderBlockEndColor: color.line,
    fontFamily: font.sans,
    fontSize: type.labelSize,
    color: color.fgMuted
  },
  sortLabel: { flexShrink: 0 },
  select: {
    flexGrow: 1,
    minWidth: 0,
    fontSize: type.title3Size,
    color: color.fg,
    backgroundColor: color.surfaceRaised,
    padding: space.s2,
    borderRadius: shape.radiusS,
    borderWidth: shape.hairline,
    borderStyle: "solid",
    borderColor: color.line
  },
  head: {
    overflow: "hidden",
    scrollbarGutter: "stable",
    display: "grid",
    backgroundColor: color.surfaceSunken,
    borderBlockEndWidth: shape.hairline,
    borderBlockEndStyle: "solid",
    borderBlockEndColor: color.line
  },
  headRow: { display: "flex", maxWidth: "100%", alignItems: "center", gap: space.s2 },
  headCell: {
    display: "flex",
    flexDirection: "column",
    gap: space.s1,
    alignItems: "flex-start",
    backgroundColor: "transparent",
    minWidth: 0,
    overflowWrap: "anywhere",
    borderWidth: 0,
    textAlign: "start",
    paddingBlock: space.s3,
    paddingInline: space.s4,
    cursor: { default: "default", ":enabled": "pointer" },
    outline: { default: "none", ":focus-visible": `${shape.focusWidth} solid ${color.lineFocus}` },
    outlineOffset: `-${shape.focusWidth}`
  },
  headCellEnd: { alignItems: "flex-end", textAlign: "end" },
  headLabel: {
    fontFamily: font.mono,
    fontSize: type.microSize,
    fontWeight: type.microWeight,
    letterSpacing: type.microTracking,
    lineHeight: type.microLine,
    color: { default: color.fgSubtle, ":hover": color.fg }
  },
  headActive: { color: color.fg },
  headHint: {
    fontFamily: font.sans,
    fontSize: type.microSize,
    letterSpacing: "normal",
    lineHeight: type.microLine,
    color: color.fgSubtle,
    maxWidth: "100%"
  },
  scroller: { overflowY: "auto", scrollbarGutter: "stable", minHeight: 0 },
  body: { position: "relative", width: "100%" },
  row: {
    display: "grid",
    position: "absolute",
    minHeight: shape.rowHeight,
    insetBlockStart: 0,
    insetInlineStart: 0,
    width: "100%",
    alignItems: "center",
    borderBlockEndWidth: shape.hairline,
    borderBlockEndStyle: "solid",
    borderBlockEndColor: color.line,
    backgroundColor: { default: "transparent", ":hover": color.surfaceHover },
    transitionProperty: "background-color",
    transitionDuration: motion.hover,
    transitionTimingFunction: motion.ease
  },
  clickable: {
    cursor: "pointer",
    outline: { default: "none", ":focus-visible": `${shape.focusWidth} solid ${color.lineFocus}` },
    outlineOffset: `-${shape.focusWidth}`
  },
  flagged: { boxShadow: `inset ${shape.stripe} 0 0 ${color.signal}` },
  cell: {
    fontFamily: font.sans,
    fontSize: type.bodySize,
    letterSpacing: type.bodyTracking,
    color: color.fg,
    paddingBlock: space.s2,
    paddingInline: space.s4,
    minWidth: 0
  },
  cellEnd: { textAlign: "end" },
  record: { paddingBlock: space.s3 },
  field: {
    display: "grid",
    gridTemplateColumns: "minmax(0, 2fr) minmax(0, 3fr)",
    alignItems: "baseline",
    gap: space.s3,
    paddingBlock: space.s1,
    overflowWrap: "anywhere"
  },
  value: { minWidth: 0, textAlign: "end", justifySelf: "end", maxWidth: "100%" },
  key: { fontFamily: font.sans, fontSize: type.labelSize, color: color.fgSubtle }
});

function SortPicker<Row>({
  columns,
  sort,
  onChange
}: {
  columns: readonly Column<Row>[];
  sort: Sort | null;
  onChange: (sort: Sort | null) => void;
}) {
  const t = useTranslation();
  const options = columns
    .filter((column) => column.sortValue)
    .flatMap(({ id, header }) =>
      (["asc", "desc"] as const).map((direction) => ({
        id,
        direction,
        label: `${header} · ${direction === "asc" ? t("Ascending") : t("Descending")}`
      }))
    );
  const index = options.findIndex(
    (option) => option.id === sort?.id && option.direction === sort.direction
  );
  return (
    <label {...stylex.props(styles.sort)}>
      <span {...stylex.props(styles.sortLabel)}>{t("Sort by")}</span>
      <select
        value={index}
        onChange={(event) => {
          const next = options[Number(event.target.value)];
          onChange(next ? { id: next.id, direction: next.direction } : null);
        }}
        {...stylex.props(styles.select)}
      >
        <option value={-1}>{t("Original order")}</option>
        {options.map(({ id, direction, label }, i) => (
          <option key={id + direction} value={i}>
            {label}
          </option>
        ))}
      </select>
    </label>
  );
}

type Sort = { id: string; direction: "asc" | "desc" };

function compare(a: number | string, b: number | string) {
  if (typeof a === "number" && typeof b === "number") return a - b;
  return String(a).localeCompare(String(b));
}

export function DataPanel<Row>({
  columns,
  rows,
  rowKey,
  emptyTitle,
  emptyDetail,
  isFlagged,
  initialSort,
  onOpen
}: {
  columns: readonly Column<Row>[];
  rows: readonly Row[];
  rowKey: (row: Row) => string;
  emptyTitle: string;
  emptyDetail: string;
  isFlagged?: (row: Row) => boolean;
  initialSort?: Sort;
  onOpen?: (row: Row) => void;
}) {
  const frameRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const [compact, setCompact] = useState(false);
  useLayoutEffect(() => {
    const frame = frameRef.current;
    if (frame === null) return;
    const measure = () => {
      setCompact(frame.clientWidth < TABLE_MIN);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(frame);
    return () => {
      observer.disconnect();
    };
  }, []);
  const [sort, setSort] = useState(initialSort ?? null);

  const template = columns.map((column) => column.width ?? "1fr").join(" ");
  const active = sort ? columns.find((column) => column.id === sort.id) : undefined;
  const sortValue = active?.sortValue;
  const direction = sort?.direction;

  const ordered = useMemo(
    () =>
      sortValue
        ? [...rows].sort((left, right) => {
            const result = compare(sortValue(left), sortValue(right));
            return direction === "desc" ? -result : result;
          })
        : rows,
    [sortValue, direction, rows]
  );
  const layout = columns.map((column) => column.id).join(" ");
  const getItemKey = useCallback(
    (index: number) => {
      const row = ordered[index];
      return row ? `${layout}:${String(compact)}:${rowKey(row)}` : index;
    },
    [ordered, rowKey, compact, layout]
  );

  const virtualizer = useVirtualizer({
    count: ordered.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => (compact ? 24 + columns.length * 30 : 52),
    getItemKey,
    overscan: OVERSCAN
  });

  function changeSort(next: Sort | null) {
    scrollRef.current?.scrollTo({ top: 0 });
    setSort(next);
  }

  function toggleSort(id: string) {
    changeSort({ id, direction: sort?.id === id && sort.direction === "desc" ? "asc" : "desc" });
  }

  return (
    <div ref={frameRef} {...stylex.props(styles.frame)}>
      {compact ? (
        <SortPicker columns={columns} sort={sort} onChange={changeSort} />
      ) : (
        <div style={{ gridTemplateColumns: template }} {...stylex.props(styles.head)}>
          {columns.map((column) => (
            <button
              key={column.id}
              type="button"
              onClick={() => {
                toggleSort(column.id);
              }}
              disabled={!column.sortValue}
              {...stylex.props(styles.headCell, column.align === "end" && styles.headCellEnd)}
            >
              <span {...stylex.props(styles.headRow)}>
                <span
                  {...stylex.props(styles.headLabel, sort?.id === column.id && styles.headActive)}
                >
                  {column.header}
                </span>
                {sort?.id === column.id ? (
                  <Icon
                    name={sort.direction === "desc" ? "sortDown" : "sortUp"}
                    size="small"
                    tone="primary"
                  />
                ) : null}
              </span>
              {column.hint === undefined ? null : (
                <span {...stylex.props(styles.headHint)}>{column.hint}</span>
              )}
            </button>
          ))}
        </div>
      )}

      {ordered.length === 0 ? (
        <EmptyState title={emptyTitle} detail={emptyDetail} />
      ) : (
        <div ref={scrollRef} {...stylex.props(styles.scroller)}>
          <div style={{ height: virtualizer.getTotalSize() }} {...stylex.props(styles.body)}>
            {virtualizer.getVirtualItems().map((item) => {
              const row = ordered[item.index];
              if (!row) return null;
              return (
                <div
                  key={item.key}
                  data-index={item.index}
                  ref={virtualizer.measureElement}
                  role={onOpen === undefined ? undefined : "button"}
                  tabIndex={onOpen === undefined ? undefined : 0}
                  onClick={
                    onOpen === undefined
                      ? undefined
                      : () => {
                          onOpen(row);
                        }
                  }
                  onKeyDown={
                    onOpen === undefined
                      ? undefined
                      : (event) => {
                          if (
                            event.target === event.currentTarget &&
                            (event.key === "Enter" || event.key === " ")
                          ) {
                            event.preventDefault();
                            onOpen(row);
                          }
                        }
                  }
                  style={{
                    gridTemplateColumns: compact ? "minmax(0, 1fr)" : template,
                    transform: `translateY(${item.start}px)`
                  }}
                  {...stylex.props(
                    styles.row,
                    compact && styles.record,
                    onOpen !== undefined && styles.clickable,
                    isFlagged?.(row) === true && styles.flagged
                  )}
                >
                  {columns.map((column) => (
                    <div
                      key={column.id}
                      {...stylex.props(
                        styles.cell,
                        !compact && column.align === "end" && styles.cellEnd,
                        compact && styles.field
                      )}
                    >
                      {compact ? (
                        <>
                          <span title={column.hint} {...stylex.props(styles.key)}>
                            {column.header}
                          </span>
                          <div {...stylex.props(styles.value)}>{column.render(row)}</div>
                        </>
                      ) : (
                        column.render(row)
                      )}
                    </div>
                  ))}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
