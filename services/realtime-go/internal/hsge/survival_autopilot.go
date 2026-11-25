package hsge

import (
	"math"
	"sync"

	"github.com/mdkaiumhasan/flare/services/realtime-go/pkg/contracts"
)

const (
	interventionCooldownMs int64 = 90 * 1000
	maxSurvivalPods        int   = 10000
)

var cosmicIcebreakerBank = map[string][]string{
	"study": {
		"Quick study break check: what is the weirdest rabbit hole you fell into this week instead of finishing work?",
		"If you could instantly master one skill before midnight with zero effort, what are you picking?",
	},
	"music": {
		"No-skip rule: what is the one track you would play on a rooftop at 1 AM right now?",
		"What was the first live show or album that completely rewired your taste in music?",
	},
	"food": {
		"Unpopular late-night food opinion: what is the most overrated spot in town vs your secret go-to?",
		"Two-minute truce: sweet midnight snack or spicy street food after 11 PM?",
	},
	"default": {
		"Plot twist check: what small moment from today felt straight out of a movie?",
		"Two truths, zero small talk: what is something you changed your mind about this year?",
		"If everyone in this pod hopped on a train in 20 minutes with nowhere to be tomorrow, where are we heading?",
	},
}

type PodSurvivalTelemetry struct {
	PodID              string
	MemberCount        int
	ActiveSpeakerCount int
	SilenceSeconds     float64
	ElapsedPodSeconds  int
	AirtimeShares      []float64
	HasSparkCatalyst   bool
	TopicClusterHint   string
}

// CoxSurvivalAutopilot (HSGE-OMEGA Core 4):
// Evaluates proportional silence-death hazard every 5s inside active 45m pods and triggers
// Cosmic Icebreaker Cards or Mid-Flight Catalyst Drops before awkward silence kills momentum.
type CoxSurvivalAutopilot struct {
	mu                   sync.Mutex
	lastInterventionMs   map[string]int64
	promptRotationCursor map[string]int
}

func NewCoxSurvivalAutopilot() *CoxSurvivalAutopilot {
	return &CoxSurvivalAutopilot{
		lastInterventionMs:   make(map[string]int64),
		promptRotationCursor: make(map[string]int),
	}
}

func ComputeCoxSilenceHazard(tel PodSurvivalTelemetry) float64 {
	// Baseline hazard rises slightly during the critical first 180s ("ice-breaking valley")
	baseHazard := 0.22
	if tel.ElapsedPodSeconds < 180 {
		baseHazard = 0.28
	}

	gini := computeGiniCoefficient(tel.AirtimeShares)
	catalystIndicator := 0.0
	if tel.HasSparkCatalyst {
		catalystIndicator = 1.0
	}

	linearPredictor := 0.062*math.Max(0, tel.SilenceSeconds) +
		0.85*gini -
		0.34*float64(maxInt(0, tel.ActiveSpeakerCount)) -
		0.28*catalystIndicator

	instRate := baseHazard * math.Exp(math.Max(-4.0, math.Min(4.0, linearPredictor)))
	hazardProb := 1.0 - math.Exp(-instRate)
	return round4(clamp01(hazardProb))
}

func (a *CoxSurvivalAutopilot) EvaluateAndIntervene(
	tel PodSurvivalTelemetry,
	threshold float64,
	availableCatalystUserID string,
	nowUnixMs int64,
) (contracts.SurvivalInterventionEvent, bool) {
	if threshold <= 0 || threshold >= 0.99 {
		threshold = 0.70
	}
	hazard := ComputeCoxSilenceHazard(tel)
	if hazard < threshold {
		return contracts.SurvivalInterventionEvent{}, false
	}

	a.mu.Lock()
	defer a.mu.Unlock()

	if last, ok := a.lastInterventionMs[tel.PodID]; ok && nowUnixMs-last < interventionCooldownMs {
		return contracts.SurvivalInterventionEvent{}, false
	}
	if _, exists := a.lastInterventionMs[tel.PodID]; !exists && len(a.lastInterventionMs) >= maxSurvivalPods {
		for k, ts := range a.lastInterventionMs {
			if nowUnixMs-ts > 3600_000 {
				delete(a.lastInterventionMs, k)
				delete(a.promptRotationCursor, k)
			}
		}
		if len(a.lastInterventionMs) >= maxSurvivalPods {
			for k := range a.lastInterventionMs {
				delete(a.lastInterventionMs, k)
				delete(a.promptRotationCursor, k)
				break
			}
		}
	}
	a.lastInterventionMs[tel.PodID] = nowUnixMs

	// Tier 2 severe hazard (>= 0.86): inject waiting Spark Catalyst if pod has room (< 7 members)
	if hazard >= 0.86 && tel.MemberCount < MaxPodParticipants && availableCatalystUserID != "" {
		return contracts.SurvivalInterventionEvent{
			PodId:                  tel.PodID,
			SilenceHazardScore:     hazard,
			InterventionType:       "MID_FLIGHT_CATALYST_INJECTION",
			SparkPromptText:        "New Spark Catalyst joined the campfire!",
			InjectedCatalystUserId: availableCatalystUserID,
			TriggeredAtUnixMs:      nowUnixMs,
		}, true
	}

	// Tier 1 moderate-high hazard: drop tailored Cosmic Icebreaker Card
	bank, ok := cosmicIcebreakerBank[tel.TopicClusterHint]
	if !ok || len(bank) == 0 {
		bank = cosmicIcebreakerBank["default"]
	}
	cursor := a.promptRotationCursor[tel.PodID]
	prompt := bank[cursor%len(bank)]
	a.promptRotationCursor[tel.PodID] = cursor + 1

	return contracts.SurvivalInterventionEvent{
		PodId:                  tel.PodID,
		SilenceHazardScore:     hazard,
		InterventionType:       "COSMIC_ICEBREAKER_CARD",
		SparkPromptText:        prompt,
		InjectedCatalystUserId: "",
		TriggeredAtUnixMs:      nowUnixMs,
	}, true
}

func (a *CoxSurvivalAutopilot) ClearPod(podID string) {
	a.mu.Lock()
	delete(a.lastInterventionMs, podID)
	delete(a.promptRotationCursor, podID)
	a.mu.Unlock()
}
