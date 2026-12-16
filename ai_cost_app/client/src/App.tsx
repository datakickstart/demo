import { useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import {
  Alert,
  AlertDescription,
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Empty,
  EmptyDescription,
  EmptyTitle,
  Input,
  LineChart,
  Skeleton,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  useAnalyticsQuery,
} from '@databricks/appkit-ui/react';
import { sql } from '@databricks/appkit-ui/js';
import { ArrowRightLeft, ChartNoAxesCombined, Plus, Trash2 } from 'lucide-react';
import {
  dailyTrend,
  canonicalModel,
  clientBreakdown,
  inScope,
  modelPrices,
  normalizeModel,
  priceAssumption,
  setPriceOverride,
  periodDays,
  project,
  summarizeCosts,
} from '../../shared/costs';
import type { CostRow, Overrides, Scope, TokenRow } from '../../shared/costs';
import { sampleData } from '../../shared/sample';
import pricing from '../../config/pricing.json';

const money = (value: number) =>
  new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 4 }).format(value);
const count = (value: number) => new Intl.NumberFormat('en-US').format(value);
const dayAgo = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10);
const allScope: Scope = { type: 'all', value: '' };

function Notice({ children }: { children: ReactNode }) {
  return (
    <Alert>
      <AlertDescription>{children}</AlertDescription>
    </Alert>
  );
}

function NoData({ children }: { children: ReactNode }) {
  return (
    <Empty>
      <EmptyTitle>No usage found</EmptyTitle>
      <EmptyDescription>{children}</EmptyDescription>
    </Empty>
  );
}

function Choice({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: string[];
  onChange: (value: string) => void;
}) {
  return (
    <label className="field">
      <span>{label}</span>
      <select aria-label={label} value={value} onChange={(event) => onChange(event.target.value)}>
        {options.map((option) => (
          <option key={option} value={option}>
            {option || 'Choose a model'}
          </option>
        ))}
      </select>
    </label>
  );
}

function ScopeControl({ scope, onChange }: { scope: Scope; onChange: (scope: Scope) => void }) {
  return (
    <div className="flex flex-wrap gap-3 items-end">
      <Choice
        label="Scope"
        value={scope.type}
        options={['all', 'client', 'endpoint', 'requester']}
        onChange={(type) => {
          if (type === 'all' || type === 'client' || type === 'endpoint' || type === 'requester')
            onChange({ type, value: '' });
        }}
      />
      {scope.type !== 'all' && (
        <label className="field">
          <span>Exact scope value</span>
          <Input
            aria-label="Exact scope value"
            value={scope.value}
            onChange={(event) => onChange({ ...scope, value: event.target.value })}
          />
        </label>
      )}
    </div>
  );
}

export default function App() {
  const [runtime, setRuntime] = useState<{ mock: boolean } | null>(null);
  const [runtimeError, setRuntimeError] = useState('');
  const [start, setStart] = useState(dayAgo(30));
  const [end, setEnd] = useState(dayAgo(0));
  const [draftStart, setDraftStart] = useState(start);
  const [draftEnd, setDraftEnd] = useState(end);
  const [dateError, setDateError] = useState('');
  const [queryScope, setQueryScope] = useState<Scope>(allScope);
  useEffect(() => {
    const controller = new AbortController();
    void fetch('/api/runtime', { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error('Cannot load app configuration.');
        const result: unknown = await response.json();
        if (typeof result !== 'object' || result === null || !('mock' in result) || typeof result.mock !== 'boolean')
          throw new Error('Invalid app configuration.');
        setRuntime({ mock: result.mock });
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted)
          setRuntimeError(error instanceof Error ? error.message : 'Configuration failed.');
      });
    return () => controller.abort();
  }, []);
  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="border-b bg-card">
        <div className="shell flex items-center gap-3 py-5">
          <ChartNoAxesCombined aria-hidden="true" className="text-primary" />
          <div>
            <p className="eyebrow">DATABRICKS · FINOPS</p>
            <h1>AI cost explorer</h1>
          </div>
          <Badge variant="outline" className="ml-auto">
            {runtime?.mock ? 'Sample data · mock mode' : 'Analytics · SQL warehouse'}
          </Badge>
        </div>
      </header>
      <main className="shell space-y-6 py-8">
        <section className="flex flex-wrap justify-between gap-5 items-end">
          <div>
            <h2>Understand spend. Explore a model swap.</h2>
            <p className="text-muted-foreground">Unity Gateway + Genie · USD list-price estimates, not your invoice.</p>
          </div>
          <form
            className="flex flex-wrap gap-3 items-end"
            onSubmit={(event) => {
              event.preventDefault();
              try {
                periodDays(draftStart, draftEnd);
                if (draftEnd > dayAgo(0)) throw new Error('Use completed UTC days; end must not exceed today.');
                setStart(draftStart);
                setEnd(draftEnd);
                setDateError('');
              } catch (error) {
                setDateError(error instanceof Error ? error.message : 'Invalid range');
              }
            }}
          >
            <label className="field">
              <span>Start (UTC)</span>
              <Input type="date" required value={draftStart} onChange={(event) => setDraftStart(event.target.value)} />
            </label>
            <label className="field">
              <span>End (exclusive, UTC)</span>
              <Input type="date" required value={draftEnd} onChange={(event) => setDraftEnd(event.target.value)} />
            </label>
            <Button type="submit">Apply dates</Button>
          </form>
        </section>
        {dateError && <Notice>{dateError}</Notice>}
        <Notice>
          Genie billed cost uses GENIE-origin DBUs × effective USD list prices (explicit free SKU at $0). Billing
          exposes surface/channel and optional model/token metadata; those token fields are not populated in the
          observed Genie rows. Gateway request telemetry separately exposes model tokens and cache classes. It does not
          determine Genie PAYGO billing or get added to Genie billed dollars.
        </Notice>
        {runtimeError && <Notice>{runtimeError} Reload to retry.</Notice>}
        {!runtime && !runtimeError && <Skeleton className="h-48 w-full" />}
        {runtime &&
          (runtime.mock ? (
            <MockData key={start + end} start={start} end={end} queryScope={queryScope} setQueryScope={setQueryScope} />
          ) : (
            <LiveData
              key={JSON.stringify([start, end])}
              start={start}
              end={end}
              queryScope={queryScope}
              setQueryScope={setQueryScope}
            />
          ))}
      </main>
    </div>
  );
}

interface DataProps {
  start: string;
  end: string;
  queryScope: Scope;
  setQueryScope: (scope: Scope) => void;
}

function LiveData(props: DataProps) {
  const dates = useMemo(
    () => ({ start_date: sql.date(props.start), end_date: sql.date(props.end) }),
    [props.start, props.end]
  );
  const tokenParams = useMemo(
    () => ({
      ...dates,
      scope_type: sql.string(props.queryScope.type),
      scope_value: sql.string(props.queryScope.value),
    }),
    [dates, props.queryScope.type, props.queryScope.value]
  );
  const costs = useAnalyticsQuery('costs', dates);
  const tokens = useAnalyticsQuery('tokens', tokenParams);
  return (
    <Dashboard
      {...props}
      costs={costs.data ?? []}
      tokens={tokens.data ?? []}
      costLoading={costs.loading}
      tokenLoading={tokens.loading}
      costError={costs.error}
      tokenError={tokens.error}
      mock={false}
    />
  );
}

function MockData(props: DataProps) {
  const data = sampleData(props.start, props.end);
  const detail = data.tokens.filter((row) => row.kind === 'detail' && inScope(row, props.queryScope));
  const tokens = [
    ...detail,
    {
      ...data.tokens.find((row) => row.kind === 'summary')!,
      model: 'All models',
      client: 'All clients',
      endpoint: 'All endpoints',
      requester: 'All requesters',
      kind: 'summary',
      input_tokens: detail.reduce((sum, row) => sum + Number(row.input_tokens), 0),
      output_tokens: detail.reduce((sum, row) => sum + Number(row.output_tokens), 0),
      cache_read_tokens: detail.reduce((sum, row) => sum + Number(row.cache_read_tokens), 0),
      cache_write_tokens: detail.reduce((sum, row) => sum + Number(row.cache_write_tokens), 0),
      requests: detail.reduce((sum, row) => sum + Number(row.requests), 0),
      missing_requests: 0,
      total_groups: detail.length,
      freshness: props.end,
    },
  ];
  return (
    <Dashboard
      {...props}
      costs={data.costs}
      tokens={tokens}
      costLoading={false}
      tokenLoading={false}
      costError={null}
      tokenError={null}
      mock
    />
  );
}

function Dashboard({
  costs,
  tokens,
  costLoading,
  tokenLoading,
  costError,
  tokenError,
  mock,
  ...props
}: DataProps & {
  costs: CostRow[];
  tokens: TokenRow[];
  costLoading: boolean;
  tokenLoading: boolean;
  costError: string | null;
  tokenError: string | null;
  mock: boolean;
}) {
  const [dimension, setDimension] = useState('product');
  const [scopeDraft, setScopeDraft] = useState(props.queryScope);
  const summary = summarizeCosts(costs);
  const tokenSummary = tokens.find((row) => row.kind === 'summary');
  const detail = tokens.filter((row) => row.kind === 'detail');
  const freshness =
    costs
      .filter((row) => row.dimension === 'daily')
      .map((row) => row.freshness)
      .sort()
      .at(-1) ?? 'Unavailable';
  const tokenFreshness = tokenSummary?.freshness || 'Unavailable';
  const breakdown = costs.filter((row) => row.dimension === dimension);
  const clients = clientBreakdown(tokens);
  const trend = dailyTrend(costs, props.start, props.end);
  const truncated = Number(tokenSummary?.total_groups ?? 0) > 500;
  const subtotal = summary.unpriced > 0 ? 'Known-price subtotal' : 'Total estimated spend';
  const costUnavailable = costLoading || !!costError || !costs.length;
  return (
    <>
      <p className="text-xs text-muted-foreground">
        {mock
          ? 'Synthetic sample — not workspace usage.'
          : 'Source: system.billing.usage + list_prices; external_model_spend adds provider USD estimates. Queries run as the app service principal (local: your profile). Billing and request tokens are never joined.'}{' '}
        Period: {props.start} ≤ UTC date &lt; {props.end}. Data can lag.
      </p>
      {costError && (
        <Notice>
          Billing query failed: {costError} Check system-table SELECT and warehouse CAN_USE permissions; reload to
          retry. Token data may still be available.
        </Notice>
      )}
      {summary.unpriced > 0 && (
        <Notice>
          {count(summary.unpriced)} billing records have missing/ambiguous prices, null amounts or crossing price
          intervals. Spend is a known-price subtotal, NOT a complete total.
        </Notice>
      )}
      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4" aria-label="Cost overview">
        {[
          {
            title: subtotal,
            value: costUnavailable ? '—' : money(summary.total),
            note: 'Selected period · Gateway + Genie',
          },
          {
            title: 'Unity Gateway',
            value: costUnavailable ? '—' : money(summary.gateway),
            note: 'Inference + UC Gateway fees + external estimates',
          },
          {
            title: 'Genie',
            value:
              costLoading || costError || summary.genieState === 'absent'
                ? '—'
                : money(summary.genie) + (summary.genieState === 'unpriced' ? ' known subtotal' : ' billed'),
            note:
              summary.genieState === 'free'
                ? 'Usage present · free SKU'
                : summary.genieState === 'absent'
                  ? 'No GENIE billing usage in this period'
                  : summary.genieState === 'unpriced'
                    ? 'Usage present · unpriced records · known-price subtotal only'
                    : 'Usage present · priced GENIE billing',
          },
          {
            title: 'Gateway tokens',
            value:
              tokenLoading || tokenError || !tokenSummary
                ? '—'
                : count(Number(tokenSummary.input_tokens ?? 0) + Number(tokenSummary.output_tokens ?? 0)),
            note:
              'Known paired tokens · scope: ' +
              props.queryScope.type +
              (props.queryScope.value ? ' / ' + props.queryScope.value : ''),
          },
        ].map((metric) => (
          <Card key={metric.title}>
            <CardHeader>
              <CardDescription>{metric.title}</CardDescription>
            </CardHeader>
            <CardContent>
              {costLoading && metric.title !== 'Gateway tokens' ? (
                <Skeleton className="h-9 w-28" />
              ) : (
                <p className="metric">{metric.value}</p>
              )}
              <p className="text-xs text-muted-foreground mt-3">{metric.note}</p>
              {metric.title === 'Genie' &&
                summary.genieSurfaces.map((surface) => (
                  <p key={surface.surface} className="text-xs mt-1">
                    {surface.surface}: {count(surface.free + surface.paid)} DBUs
                  </p>
                ))}
              <p className="text-xs text-muted-foreground mt-1">
                Source latest: {metric.title === 'Gateway tokens' ? tokenFreshness : freshness} · no prior-period
                comparison
              </p>
            </CardContent>
          </Card>
        ))}
      </section>
      <Card>
        <CardHeader>
          <CardTitle>Genie by surface · billed usage</CardTitle>
          <CardDescription>
            GENIE origin only; paid usage retains its inference SKU. Unknown prices are not free.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {costLoading ? (
            <Skeleton className="h-28" />
          ) : costError ? (
            <Notice>Genie billing unavailable.</Notice>
          ) : !summary.genieSurfaces.length ? (
            <NoData>No GENIE billing rows in this period.</NoData>
          ) : (
            <SimpleTable
              headings={['Surface / channels', 'DBUs', 'Free DBUs', 'Paid-SKU DBUs', 'Billed USD']}
              rows={summary.genieSurfaces.map((surface) => [
                surface.surface + ' / ' + surface.channels,
                count(surface.free + surface.paid),
                count(surface.free),
                count(surface.paid),
                money(surface.cost) + (surface.unpriced ? ' · partial / unpriced' : ''),
              ])}
            />
          )}
          <p className="text-sm">
            Genie Code / Code CLI is billed in DBUs under GENIE, with 150 free DBUs per human user per month. Service
            principals are excluded from that allowance. Paid usage uses the regional Serverless Real-Time Inference
            SKU. No additional promotional discount is applied on top of billed DBUs.{' '}
            <a className="underline" href="https://docs.databricks.com/aws/en/genie-code/genie-code-cli#billing">
              Code CLI billing
            </a>
            {' · '}
            <a className="underline" href="https://docs.databricks.com/aws/en/genie/monitor-cost">
              Genie cost monitoring
            </a>
            .
          </p>
        </CardContent>
      </Card>
      <section className="grid gap-6 xl:grid-cols-2">
        <Card className="min-w-0">
          <CardHeader>
            <CardTitle>Daily estimated spend · USD</CardTitle>
            <CardDescription>
              {props.start} to {props.end} (exclusive) · partial days plot known-price subtotals; gaps mean no priced
              data.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {costLoading ? (
              <Skeleton className="h-72" />
            ) : costError ? (
              <Notice>Daily trend unavailable.</Notice>
            ) : costs.length === 0 ? (
              <NoData>Widen the date range or verify source-table access.</NoData>
            ) : (
              <>
                {trend.some((entry) => entry.partial) && (
                  <Notice>
                    Partial days (known-price subtotal only):{' '}
                    {trend
                      .filter((entry) => entry.partial)
                      .map((entry) => entry.date)
                      .join(', ')}
                    .
                  </Notice>
                )}
                <LineChart
                  data={trend}
                  xKey="date"
                  yKey={['Unity Gateway', 'Genie']}
                  colorPalette="categorical"
                  height={280}
                  ariaLabel="Daily spend in USD by product"
                  valueFormatter={(value) => money(Number(value))}
                />
                <details>
                  <summary>Accessible daily values</summary>
                  <SimpleTable
                    headings={['UTC day', 'Gateway USD', 'Genie USD', 'Coverage']}
                    rows={trend.map((entry) => [
                      entry.date,
                      entry['Unity Gateway'] === null ? 'No priced data' : money(entry['Unity Gateway']),
                      entry.Genie === null ? 'No priced data' : money(entry.Genie),
                      entry.partial ? 'Partial · known-price subtotal' : 'No unpriced records',
                    ])}
                  />
                </details>
              </>
            )}
          </CardContent>
        </Card>
        <Card className="min-w-0">
          <CardHeader>
            <CardTitle>Where spend lands</CardTitle>
            <CardDescription>
              Top 50 groups per dimension, ranked server-side by absolute USD. Totals include all groups.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <Choice
              label="Break down by"
              value={dimension}
              options={['product', 'model', 'endpoint', 'requester', 'client/tool']}
              onChange={setDimension}
            />
            {dimension === 'client/tool' ? (
              tokenLoading ? (
                <Skeleton className="h-40" />
              ) : tokenError ? (
                <Notice>Client telemetry unavailable: {tokenError}</Notice>
              ) : !clients.length ? (
                <NoData>No client telemetry for this token scope.</NoData>
              ) : (
                <>
                  <SimpleTable
                    headings={['Client/tool', 'Request kind', 'Requests', 'Input tokens', 'Output tokens']}
                    rows={clients.map((entry) => [
                      entry.client,
                      entry.kind,
                      count(entry.requests),
                      count(entry.input),
                      count(entry.output),
                    ])}
                  />
                  <p className="text-xs text-muted-foreground">
                    Token-scope telemetry, not allocated billing dollars.
                    {truncated ? ' Partial: only the returned 500 groups are shown; narrow scope.' : ''} MCP calls
                    remain separate from model inference.
                  </p>
                </>
              )
            ) : costLoading ? (
              <Skeleton className="h-64" />
            ) : costError ? (
              <Notice>Breakdown unavailable.</Notice>
            ) : !breakdown.length ? (
              <NoData>Try another date range.</NoData>
            ) : (
              <>
                <SimpleTable
                  headings={['Group / product', 'Estimated USD', 'Unpriced records']}
                  rows={breakdown.map((row) => [
                    row.label + ' / ' + row.product,
                    row.cost_usd === null ? 'Unknown' : money(Number(row.cost_usd)),
                    count(Number(row.unpriced)),
                  ])}
                />
                <p className="text-xs text-muted-foreground">
                  Showing {breakdown.length} of {Number(breakdown[0]?.dimension_rows ?? 0)} groups. Genie model labels
                  identify billing surfaces, not token models.
                </p>
              </>
            )}
          </CardContent>
        </Card>
      </section>
      <Card>
        <CardHeader>
          <CardTitle>Unity Gateway token coverage</CardTitle>
          <CardDescription>
            Request data is independently aggregated. This scope changes token data and scenarios only, not billing
            spend.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <ScopeControl scope={scopeDraft} onChange={setScopeDraft} />
          <Button
            variant="outline"
            onClick={() => props.setQueryScope(scopeDraft)}
            disabled={scopeDraft.type !== 'all' && !scopeDraft.value}
          >
            Load token scope
          </Button>
          {tokenError ? (
            <Notice>Token query failed: {tokenError} Billing costs remain independent. Reload to retry.</Notice>
          ) : tokenLoading ? (
            <Skeleton className="h-40" />
          ) : (
            <>
              <p className="text-sm">
                Input: {count(Number(tokenSummary?.input_tokens ?? 0))} · Output:{' '}
                {count(Number(tokenSummary?.output_tokens ?? 0))} · Requests:{' '}
                {count(Number(tokenSummary?.requests ?? 0))} · Missing token pairs:{' '}
                {count(Number(tokenSummary?.missing_requests ?? 0))}. Latest event: {tokenFreshness}.
              </p>
              <p className="text-xs text-muted-foreground">
                Only model-inference requests with both token counts enter projections. Missing tokens are unknown, not
                zero. Cache classes partition input tokens; unspecified cache counts are treated as zero. Genie-tagged
                Gateway traffic (billed as Model Serving) is separate from GENIE billing and non-additive with it.
                Attribution is confirmed by explicit coding-agent/client metadata, inferred from user agent, or unknown
                — a system.ai name alone does not identify Genie.
              </p>
              {truncated && (
                <Notice>
                  More than 500 token groups: summary is complete, detail is capped. Narrow the token scope above;
                  projections are blocked until detail is complete.
                </Notice>
              )}
              {!detail.length ? (
                <NoData>Try a wider date range or a different exact token scope.</NoData>
              ) : (
                <details>
                  <summary>Model, endpoint, client and requester tokens ({detail.length} groups)</summary>
                  <SimpleTable
                    headings={[
                      'Model / endpoint',
                      'Client / requester',
                      'Input tokens',
                      'Output tokens',
                      'Missing pairs',
                      'Kind / attribution',
                      'Coding agent / session surface',
                      'User agent / invocation source',
                      'Cache read / write (5m / 1h)',
                    ]}
                    rows={detail.map((row) => [
                      row.model + ' / ' + row.endpoint,
                      row.client + ' / ' + row.requester,
                      row.input_tokens === null ? 'Unknown' : count(Number(row.input_tokens)),
                      row.output_tokens === null ? 'Unknown' : count(Number(row.output_tokens)),
                      count(Number(row.missing_requests)),
                      row.request_kind + ' / ' + row.attribution_status,
                      (row.coding_agent ?? 'Unknown') + ' / ' + (row.session_surface ?? 'Unknown'),
                      (row.user_agent ?? 'Unknown') + ' / ' + (row.invocation_source ?? 'Unknown'),
                      count(Number(row.cache_read_tokens)) +
                        ' / ' +
                        count(Number(row.cache_write_tokens)) +
                        ' (' +
                        count(Number(row.cache_write_5m_tokens)) +
                        ' / ' +
                        count(Number(row.cache_write_1h_tokens)) +
                        ')',
                    ])}
                  />
                </details>
              )}
            </>
          )}
        </CardContent>
      </Card>
      {!tokenLoading && !tokenError && (
        <Projector
          key={JSON.stringify([props.start, props.end, props.queryScope])}
          rows={tokens}
          days={periodDays(props.start, props.end)}
          blocked={truncated}
        />
      )}
    </>
  );
}

function SimpleTable({ headings, rows }: { headings: string[]; rows: (string | number)[][] }) {
  return (
    <div className="table-scroll">
      <Table>
        <TableHeader>
          <TableRow>
            {headings.map((heading) => (
              <TableHead key={heading}>{heading}</TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((cells) => (
            <TableRow key={cells.join('|')}>
              {cells.map((cell, index) => (
                <TableCell key={headings[index]}>{cell}</TableCell>
              ))}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

function Projector({ rows, days, blocked }: { rows: TokenRow[]; days: number; blocked: boolean }) {
  const [scenarios, setScenarios] = useState(['initial']);
  const [overrides, setOverrides] = useState<Overrides>({});
  const models = [
    ...new Set([
      ...modelPrices.map((entry) => entry.model),
      ...rows
        .filter((row) => row.kind === 'detail' && row.request_kind === 'model_inference')
        .map((row) => canonicalModel(row.model)),
    ]),
  ].sort();
  return (
    <Card className="projection-panel">
      <CardHeader>
        <div className="flex flex-wrap items-center gap-2">
          <ArrowRightLeft size={20} />
          <CardTitle>What if you swapped models?</CardTitle>
          <Badge variant="outline">Editable assumptions</Badge>
        </div>
        <CardDescription>
          Each row is an independent alternative, not additive. Current and projected inference costs both use assumed
          prices × the same observed volumes: a gross model-consumption estimate, not Genie PAYGO billing. They are NOT
          the billed totals above, including for Genie-tagged Gateway traffic.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        <Notice>
          Unity Gateway only. A 30-day projection = selected-period estimate ÷ {days} calendar days × 30; not a
          forecast. Excludes GENIE billed DBUs, Gateway fees, reasoning surcharges, batch/long-context rates, quality
          and tokenization changes. Negative delta means lower cost.
        </Notice>
        {blocked ? (
          <Notice>Projection disabled: load a narrower token scope first.</Notice>
        ) : rows.some((row) => row.kind === 'detail' && row.request_kind === 'model_inference') ? (
          <>
            {scenarios.map((id) => (
              <ScenarioRow
                key={id}
                rows={rows}
                days={days}
                models={models}
                overrides={overrides}
                onRemove={() => setScenarios(scenarios.filter((entry) => entry !== id))}
              />
            ))}
            <Button variant="outline" onClick={() => setScenarios([...scenarios, crypto.randomUUID()])}>
              <Plus size={16} /> Add scenario
            </Button>
          </>
        ) : (
          <NoData>No observed Gateway token groups to project. Change dates or token scope.</NoData>
        )}
        <details>
          <summary>Price assumptions · USD per 1M input / output tokens</summary>
          <p className="text-sm text-muted-foreground py-3">
            {pricing.note} Edit config/pricing.json for persistent defaults; UI overrides reset on reload/date/scope
            changes.
          </p>
          <div className="table-scroll">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Model</TableHead>
                  <TableHead>Input USD / 1M</TableHead>
                  <TableHead>Output USD / 1M</TableHead>
                  <TableHead>Cache read USD / 1M</TableHead>
                  <TableHead>Cache write USD / 1M</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {models.map((model) => {
                  const price = priceAssumption(model, overrides);
                  return (
                    <TableRow key={model}>
                      <TableCell>{model}</TableCell>
                      {(['input', 'output', 'cacheRead', 'cacheWrite'] as const).map((side) => (
                        <TableCell key={side}>
                          <Input
                            type="number"
                            min="0"
                            step="any"
                            aria-label={model + ' ' + side + ' USD per million'}
                            placeholder={side.startsWith('cache') ? 'Input rate fallback' : 'Required'}
                            value={price?.[side] != null && Number.isFinite(price[side]) ? price[side] : ''}
                            onChange={(event) =>
                              setOverrides(
                                setPriceOverride(overrides, model, {
                                  input: price?.input ?? Number.NaN,
                                  output: price?.output ?? Number.NaN,
                                  cacheRead: price?.cacheRead,
                                  cacheWrite: price?.cacheWrite,
                                  [side]:
                                    event.target.value === ''
                                      ? side.startsWith('cache')
                                        ? null
                                        : Number.NaN
                                      : Number(event.target.value),
                                })
                              )
                            }
                          />
                        </TableCell>
                      ))}
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
          <Button className="mt-3" variant="outline" onClick={() => setOverrides({})}>
            Reset price overrides
          </Button>
        </details>
      </CardContent>
    </Card>
  );
}

function ScenarioRow({
  rows,
  days,
  models,
  overrides,
  onRemove,
}: {
  rows: TokenRow[];
  days: number;
  models: string[];
  overrides: Overrides;
  onRemove: () => void;
}) {
  const observed = [
    ...new Set(
      rows
        .filter((row) => row.kind === 'detail' && row.request_kind === 'model_inference')
        .map((row) => canonicalModel(row.model))
    ),
  ].sort();
  const [current, setCurrent] = useState(
    observed.find((model) => normalizeModel(model) === 'claude-sonnet-4-6') ?? observed[0] ?? ''
  );
  const [replacement, setReplacement] = useState('gpt-5-mini');
  const [scope, setScope] = useState<Scope>(allScope);
  let projection: ReturnType<typeof project> | undefined;
  let error = '';
  try {
    projection = project(rows, { scope, current, replacement }, days, overrides);
  } catch (reason) {
    error = reason instanceof Error ? reason.message : 'Projection failed';
  }
  return (
    <section className="scenario space-y-4" aria-label="Model swap scenario">
      <div className="flex flex-wrap items-end gap-4">
        <ScopeControl scope={scope} onChange={setScope} />
        <Choice label="Current model" value={current} options={observed} onChange={setCurrent} />
        <Choice label="Replacement model" value={replacement} options={models} onChange={setReplacement} />
        <Button variant="ghost" size="icon" aria-label="Remove scenario" onClick={onRemove}>
          <Trash2 size={16} />
        </Button>
      </div>
      {error && <Notice>{error}</Notice>}
      {projection?.cacheFallback && (
        <Notice>
          Cache read/write price unset: using the input price for those observed cache tokens on the current or
          replacement model.
        </Notice>
      )}
      {projection && (
        <>
          <div className="grid sm:grid-cols-3 gap-4">
            <div>
              <p className="eyebrow">CURRENT · ASSUMED</p>
              <p className="text-2xl font-semibold">{money(projection.current)}</p>
            </div>
            <div className="assumption">
              <p className="eyebrow">PROJECTED · ASSUMED</p>
              <p className="text-2xl font-semibold">{money(projection.projected)}</p>
            </div>
            <div>
              <p className="eyebrow">DELTA · PROJECTED − CURRENT</p>
              <p
                className={
                  projection.absolute > 0 ? 'text-destructive text-2xl font-semibold' : 'text-2xl font-semibold'
                }
              >
                {money(projection.absolute)}{' '}
                <span className="text-sm">
                  ({projection.percent === null ? 'N/A: zero baseline' : projection.percent.toFixed(1) + '%'})
                </span>
              </p>
            </div>
          </div>
          <p className="text-sm">
            30-day run rate: {money(projection.monthlyCurrent)} current → {money(projection.monthlyProjected)} projected
            · delta {money(projection.monthlyDelta)}.
          </p>
          <p className="text-xs text-muted-foreground">
            {count(projection.input)} input + {count(projection.output)} output tokens · {count(projection.requests)}{' '}
            requests · {count(projection.missing)} missing pairs excluded. Input includes {count(projection.cacheRead)}{' '}
            cache-read and {count(projection.cacheWrite)} cache-write tokens, priced separately without double counting.
            Cache-write TTL classes share one assumed rate.
          </p>
          {projection.requests === 0 && (
            <p className="text-sm text-muted-foreground">
              No matching observations for this scope/model. Choose another combination.
            </p>
          )}
          {projection.requests > 0 && projection.requests === projection.missing && (
            <Notice>
              All matching requests lack token pairs; $0 reflects no measurable tokens, not free usage. No supported
              savings estimate.
            </Notice>
          )}
        </>
      )}
    </section>
  );
}
