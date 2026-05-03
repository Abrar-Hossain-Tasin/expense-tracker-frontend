"use client";

import { MonthPicker } from "@/components/app/month-picker";
import { PageHeading } from "@/components/app/page-heading";
import { StatCard } from "@/components/app/stat-card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { changeRequestsApi, reportsApi } from "@/lib/api";
import { downloadBlob } from "@/lib/download";
import { toMonthKey } from "@/lib/month";
import type { ChangeRequestStatus } from "@/lib/types";
import { useAuth } from "@/providers/auth-provider";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { format, parseISO, startOfMonth } from "date-fns";
import { CheckCircle2, Clock3, Download, FileClock, XCircle } from "lucide-react";
import { startTransition, useDeferredValue, useMemo, useState } from "react";
import { toast } from "sonner";

type RequestFilter = "ALL" | ChangeRequestStatus;

const requestFilters: Array<{ value: RequestFilter; label: string }> = [
  { value: "ALL", label: "All" },
  { value: "PENDING", label: "Pending" },
  { value: "APPROVED", label: "Approved" },
  { value: "REJECTED", label: "Rejected" },
];

export function RequestsView() {
  const { isAdmin } = useAuth();
  const queryClient = useQueryClient();
  const [month, setMonth] = useState(() => startOfMonth(new Date()));
  const [filter, setFilter] = useState<RequestFilter>("ALL");
  const deferredMonth = useDeferredValue(month);
  const monthKey = toMonthKey(deferredMonth);

  const requestsQuery = useQuery({
    queryKey: ["change-requests", monthKey],
    queryFn: () => changeRequestsApi.list(monthKey),
  });

  const visibleRequests = useMemo(() => {
    const requests = requestsQuery.data ?? [];
    if (filter === "ALL") {
      return requests;
    }
    return requests.filter((request) => request.status === filter);
  }, [filter, requestsQuery.data]);

  const counts = useMemo(() => {
    const requests = requestsQuery.data ?? [];
    return {
      total: requests.length,
      pending: requests.filter((request) => request.status === "PENDING").length,
      approved: requests.filter((request) => request.status === "APPROVED").length,
      rejected: requests.filter((request) => request.status === "REJECTED").length,
    };
  }, [requestsQuery.data]);

  const reviewMutation = useMutation({
    mutationFn: ({ requestId, approved }: { requestId: number; approved: boolean }) =>
      changeRequestsApi.review(requestId, { approved }),
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({ queryKey: ["change-requests"] });
      queryClient.invalidateQueries({ queryKey: ["groceries"] });
      queryClient.invalidateQueries({ queryKey: ["meals"] });
      queryClient.invalidateQueries({ queryKey: ["expenses"] });
      queryClient.invalidateQueries({ queryKey: ["settlements"] });
      toast.success(variables.approved ? "Request approved and applied." : "Request rejected.");
    },
    onError: () => toast.error("That review action did not go through."),
  });

  const exportMutation = useMutation({
    mutationFn: () => reportsApi.download("change-requests", monthKey),
    onSuccess: (blob) => {
      downloadBlob(blob, `poshhouse-change-requests-${monthKey}.pdf`);
      toast.success("PDF report downloaded.");
    },
    onError: () => toast.error("Could not export the request log."),
  });

  return (
    <div className="space-y-8">
      <PageHeading
        eyebrow="Transparency"
        title="Change requests"
        description="Every pending, approved, and rejected meal, grocery, or house-expense change stays visible here so the house can see what was requested and what actually landed."
        actions={
          <>
            <MonthPicker
              value={month}
              onChange={(nextMonth) => startTransition(() => setMonth(nextMonth))}
            />
            <Button
              type="button"
              variant="outline"
              className="h-11 rounded-xl border-border/70 bg-background/65"
              disabled={exportMutation.isPending}
              onClick={() => exportMutation.mutate()}
            >
              <Download className="mr-2 h-4 w-4" />
              Export PDF
            </Button>
          </>
        }
      />

      <div className="grid gap-4 md:grid-cols-4">
        <StatCard
          label="Request volume"
          value={String(counts.total)}
          detail={`All change traffic for ${format(month, "MMMM yyyy")}.`}
          icon={FileClock}
          tone="primary"
        />
        <StatCard
          label="Pending"
          value={String(counts.pending)}
          detail="Waiting for admin review."
          icon={Clock3}
          tone="secondary"
        />
        <StatCard
          label="Approved"
          value={String(counts.approved)}
          detail="Already applied to the live ledger."
          icon={CheckCircle2}
          tone="neutral"
        />
        <StatCard
          label="Rejected"
          value={String(counts.rejected)}
          detail="Logged for context but not applied."
          icon={XCircle}
          tone="primary"
        />
      </div>

      <Card className="border-border/70 bg-card/82 shadow-[0_18px_45px_rgba(10,14,24,0.24)]">
        <CardHeader className="space-y-4">
          <div className="space-y-1">
            <CardTitle className="font-sans text-xl font-semibold text-foreground">
              Request ledger
            </CardTitle>
            <p className="text-sm text-muted-foreground">
              Approved requests apply the real change. Rejected requests stay visible as part of the house audit trail.
            </p>
          </div>

          <Tabs value={filter} onValueChange={(value) => setFilter(value as RequestFilter)}>
            <TabsList className="h-auto rounded-2xl border border-border/70 bg-background/60 p-1">
              {requestFilters.map((requestFilter) => (
                <TabsTrigger
                  key={requestFilter.value}
                  value={requestFilter.value}
                  className="rounded-xl px-4 py-2.5"
                >
                  {requestFilter.label}
                </TabsTrigger>
              ))}
            </TabsList>
          </Tabs>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Requested</TableHead>
                <TableHead>Request</TableHead>
                <TableHead>By</TableHead>
                <TableHead>Details</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="min-w-[220px]">Review</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {visibleRequests.map((request) => (
                <TableRow key={request.id}>
                  <TableCell className="align-top">
                    <div className="space-y-1 text-sm">
                      <p className="font-medium text-foreground">#{request.id}</p>
                      <p className="text-muted-foreground">
                        {format(parseISO(request.requestedAt), "MMM d, h:mm a")}
                      </p>
                    </div>
                  </TableCell>
                  <TableCell className="align-top">
                    <div className="space-y-1">
                      <p className="font-medium text-foreground">{request.title}</p>
                      <p className="text-sm text-muted-foreground">
                        {request.targetType} | {request.actionType}
                      </p>
                    </div>
                  </TableCell>
                  <TableCell className="align-top text-sm text-foreground">
                    {request.requestedByName}
                  </TableCell>
                  <TableCell className="align-top">
                    <div className="space-y-1 text-sm text-muted-foreground">
                      {request.details.map((detail) => (
                        <p key={`${request.id}-${detail}`}>{detail}</p>
                      ))}
                    </div>
                  </TableCell>
                  <TableCell className="align-top">
                    <StatusBadge status={request.status} />
                  </TableCell>
                  <TableCell className="align-top">
                    {request.status === "PENDING" && isAdmin ? (
                      <div className="flex flex-wrap gap-2">
                        <Button
                          type="button"
                          size="sm"
                          className="rounded-xl bg-primary text-primary-foreground hover:bg-primary/90"
                          disabled={reviewMutation.isPending}
                          onClick={() => reviewMutation.mutate({ requestId: request.id, approved: true })}
                        >
                          Approve
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="rounded-xl border-destructive/40 bg-destructive/10 text-destructive hover:bg-destructive/15"
                          disabled={reviewMutation.isPending}
                          onClick={() => reviewMutation.mutate({ requestId: request.id, approved: false })}
                        >
                          Reject
                        </Button>
                      </div>
                    ) : (
                      <div className="space-y-1 text-sm">
                        <p className="text-foreground">
                          {request.reviewedByName ? `Reviewed by ${request.reviewedByName}` : "Awaiting review"}
                        </p>
                        {request.reviewedAt ? (
                          <p className="text-muted-foreground">
                            {format(parseISO(request.reviewedAt), "MMM d, h:mm a")}
                          </p>
                        ) : null}
                        {request.reviewNote ? (
                          <p className="text-muted-foreground">{request.reviewNote}</p>
                        ) : null}
                      </div>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}

function StatusBadge({ status }: { status: ChangeRequestStatus }) {
  if (status === "APPROVED") {
    return (
      <Badge className="rounded-full bg-green-500/14 text-green-400 hover:bg-green-500/14">
        Approved
      </Badge>
    );
  }

  if (status === "REJECTED") {
    return (
      <Badge className="rounded-full bg-red-500/14 text-red-400 hover:bg-red-500/14">
        Rejected
      </Badge>
    );
  }

  return (
    <Badge className="rounded-full bg-amber-500/14 text-amber-300 hover:bg-amber-500/14">
      Pending
    </Badge>
  );
}
