type Props = {
  value: number;
  onChange: (chairNo: number) => void;
  busyChairs?: number[];
  maxChairs?: number;
};

export function ChairSelector({
  value,
  onChange,
  busyChairs = [],
  maxChairs = 6,
}: Props) {
  const busySet = new Set(busyChairs);

  return (
    <select
      value={value}
      onChange={(e) => onChange(Number(e.target.value))}
      aria-label="Select Chair"
      className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-2 text-sm text-white"
    >
      {Array.from({ length: maxChairs }, (_, i) => i + 1).map((chair) => {
        const isBusy = busySet.has(chair);
        return (
          <option key={chair} value={chair}>
            Chair {chair} {isBusy ? '(Busy)' : '(Free)'}
          </option>
        );
      })}
    </select>
  );
}
