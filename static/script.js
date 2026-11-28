
// ==========================================
// 1. GLOBAL SETTINGS
// ==========================================

let dashboardData = null;

let mainChart = null;
let forecastChart = null;
let distributionChart = null;

let forecastData = null;

const API_URL = "";


// Chart Default Settings
Chart.defaults.color = "#aab6ca";
Chart.defaults.font.family = "Inter";


// ==========================================
// 2. HELPER FUNCTIONS
// ==========================================

function formatNumber(value, decimals = 2) {

    return Number(value).toLocaleString("en-US", {

        minimumFractionDigits: decimals,

        maximumFractionDigits: decimals

    });

}


function formatDate(date) {

    return new Date(
        date.replace(" ", "T")
    ).toLocaleString("en-GB");

}


function showMessage(message, isError = false) {

    const element = document.getElementById(
        "forecastMessage"
    );

    element.textContent = message;

    element.style.color = isError
        ? "#ff5252"
        : "#9aa8bd";

}


// Get Hour From Datetime
function getHour(date) {

    return new Date(
        date.replace(" ", "T")
    ).getHours();

}


// ==========================================
// 3. LOAD DASHBOARD DATA
// ==========================================

async function loadDashboard() {

    try {

        const response = await fetch(
            `${API_URL}/api/dashboard`
        );

        if (!response.ok) {

            throw new Error(
                "Unable to load dashboard data"
            );

        }

        dashboardData = await response.json();

        updateDashboard(dashboardData);

        console.log(
            "Hourly Dashboard Loaded Successfully!"
        );

    }

    catch (error) {

        console.error(
            "Dashboard Error:",
            error
        );

        document.getElementById(
            "dateRange"
        ).textContent = "Data unavailable";

        showMessage(
            "Unable to load dashboard. Check FastAPI server.",
            true
        );

    }

}


// ==========================================
// 4. UPDATE DASHBOARD
// ==========================================

function updateDashboard(data) {

    const values = data.history_values.map(Number);

    const dates = data.history_dates;

    if (!values.length) {

        throw new Error(
            "No historical data available"
        );

    }


    // ------------------------------
    // KPI CALCULATIONS
    // ------------------------------

    const total = values.reduce(

        (sum, value) => sum + value,

        0

    );

    const average = total / values.length;

    const peak = Math.max(...values);

    const minimum = Math.min(...values);


    // ------------------------------
    // UPDATE KPI CARDS
    // ------------------------------

    document.getElementById(
        "totalEnergy"
    ).textContent =
        `${formatNumber(total)} kWh`;


    document.getElementById(
        "avgPower"
    ).textContent =
        `${formatNumber(average)} kW`;


    document.getElementById(
        "peakLoad"
    ).textContent =
        `${formatNumber(peak)} kW`;


    document.getElementById(
        "minLoad"
    ).textContent =
        `${formatNumber(minimum)} kW`;


    // ------------------------------
    // DATE RANGE
    // ------------------------------

    const firstDate = dates[0];

    const lastDate = dates[dates.length - 1];

    document.getElementById(
        "dateRange"
    ).textContent =
        `${formatDate(firstDate)} – ${formatDate(lastDate)}`;


    // ------------------------------
    // MODEL INFORMATION
    // ------------------------------

    document.getElementById(
        "windowSize"
    ).textContent = data.window_size;


    document.getElementById(
        "recordCount"
    ).textContent =
        Number(data.total_records).toLocaleString();


    document.getElementById(
        "lastValue"
    ).textContent =
        `${formatNumber(data.last_value)} kW`;


    document.getElementById(
        "method"
    ).textContent = "Recursive";


    // ------------------------------
    // UPDATE CHARTS
    // ------------------------------

    createMainChart(
        dates,
        values
    );

    createDistributionChart(
        dates,
        values
    );

    updateInsights(
        average,
        peak,
        minimum,
        values
    );

}


// ==========================================
// 5. MAIN ACTUAL VS FORECAST CHART
// ==========================================

function createMainChart(dates, values) {

    const ctx = document.getElementById(
        "mainChart"
    ).getContext("2d");


    if (mainChart) {

        mainChart.destroy();

    }


    const gradient = ctx.createLinearGradient(
        0, 0, 0, 350
    );

    gradient.addColorStop(
        0,
        "rgba(0, 145, 255, 0.35)"
    );

    gradient.addColorStop(
        1,
        "rgba(0, 145, 255, 0.01)"
    );


    mainChart = new Chart(ctx, {

        type: "line",

        data: {

            labels: dates,

            datasets: [

                {

                    label: "Actual",

                    data: values,

                    borderColor: "#ffcc00",

                    backgroundColor: "transparent",

                    borderWidth: 2.5,

                    pointRadius: 0,

                    tension: 0.25

                },

                {

                    label: "Forecast",

                    data: values.map(() => null),

                    borderColor: "#0796ff",

                    backgroundColor: gradient,

                    borderWidth: 2.5,

                    pointRadius: 0,

                    tension: 0.3,

                    fill: true

                }

            ]

        },

        options: {

            responsive: true,

            maintainAspectRatio: false,

            interaction: {

                intersect: false,

                mode: "index"

            },

            plugins: {

                legend: {

                    display: false

                },

                tooltip: {

                    backgroundColor: "#111c2e",

                    titleColor: "#ffcc00",

                    bodyColor: "#ffffff"

                }

            },

            scales: {

                x: {

                    ticks: {

                        maxTicksLimit: 10,

                        maxRotation: 0

                    },

                    grid: {

                        color: "rgba(140,160,190,0.12)"

                    }

                },

                y: {

                    beginAtZero: true,

                    title: {

                        display: true,

                        text: "Global Active Power (kW)"

                    },

                    grid: {

                        color: "rgba(140,160,190,0.17)"

                    }

                }

            }

        }

    });

}


// ==========================================
// 6. HOURLY ENERGY DISTRIBUTION
// ==========================================

function createDistributionChart(dates, values) {

    let day = 0;

    let evening = 0;

    let night = 0;


    dates.forEach((date, index) => {

        const hour = getHour(date);

        const value = Math.max(
            0,
            values[index]
        );


        if (hour >= 6 && hour < 12) {

            day += value;

        }

        else if (hour >= 12 && hour < 18) {

            evening += value;

        }

        else {

            night += value;

        }

    });


    const total = day + evening + night;


    const percentages = total > 0

        ? [

            day / total * 100,

            evening / total * 100,

            night / total * 100

        ]

        : [0, 0, 0];


    document.getElementById(
        "dayPercent"
    ).textContent =
        `${formatNumber(percentages[0], 1)}%`;


    document.getElementById(
        "eveningPercent"
    ).textContent =
        `${formatNumber(percentages[1], 1)}%`;


    document.getElementById(
        "nightPercent"
    ).textContent =
        `${formatNumber(percentages[2], 1)}%`;


    const ctx = document.getElementById(
        "distributionChart"
    );


    if (distributionChart) {

        distributionChart.destroy();

    }


    distributionChart = new Chart(ctx, {

        type: "doughnut",

        data: {

            labels: [

                "Day (06:00 - 12:00)",

                "Evening (12:00 - 18:00)",

                "Night (18:00 - 06:00)"

            ],

            datasets: [{

                data: [

                    day,

                    evening,

                    night

                ],

                backgroundColor: [

                    "#078cff",

                    "#ff941b",

                    "#22bf4c"

                ],

                borderWidth: 0,

                hoverOffset: 8

            }]

        },

        options: {

            responsive: true,

            maintainAspectRatio: false,

            cutout: "63%",

            plugins: {

                legend: {

                    display: false

                }

            }

        }

    });

}


// ==========================================
// 7. KEY INSIGHTS
// ==========================================

function updateInsights(
    average,
    peak,
    minimum,
    values
) {

    const peakRatio = average > 0

        ? peak / average

        : 0;


    document.getElementById(
        "insight1"
    ).textContent =

        `Average hourly electricity consumption is ${formatNumber(average)} kW across the displayed history.`;


    document.getElementById(
        "insight2"
    ).textContent =

        `Maximum recorded hourly load is ${formatNumber(peak)} kW and minimum load is ${formatNumber(minimum)} kW.`;


    document.getElementById(
        "insight3"
    ).textContent =

        `Peak load is ${formatNumber(peakRatio)} times the average load.`;

}


// ==========================================
// 8. FUTURE HOURLY FORECAST API
// ==========================================

async function predictElectricity() {

    const hoursInput = document.getElementById(
        "forecastDays"
    );

    const button = document.getElementById(
        "predictBtn"
    );


    const hours = Number(hoursInput.value);


    // ------------------------------
    // VALIDATION
    // ------------------------------

    if (

        !Number.isInteger(hours) ||

        hours < 1 ||

        hours > 8760

    ) {

        showMessage(

            "Please enter a whole number between 1 and 8760.",

            true

        );

        return;

    }


    if (!dashboardData) {

        showMessage(

            "Historical data is not loaded yet.",

            true

        );

        return;

    }


    button.disabled = true;

    button.innerHTML = "Predicting...";

    showMessage(
        "Generating hourly forecast..."
    );


    try {

        const response = await fetch(

            `${API_URL}/api/forecast`,

            {

                method: "POST",

                headers: {

                    "Content-Type": "application/json"

                },

                body: JSON.stringify({

                    hours: hours

                })

            }

        );


        const result = await response.json();


        if (!response.ok) {

            throw new Error(

                result.detail || "Forecast failed"

            );

        }


        forecastData = result;


        // ------------------------------
        // FORECAST RESULT
        // ------------------------------

        const predictions = result.predictions;


        const minimum = Math.min(
            ...predictions
        );

        const maximum = Math.max(
            ...predictions
        );


        document.getElementById(
            "forecastTitle"
        ).textContent =
            `Next ${hours} Hours Forecast`;


        document.getElementById(
            "forecastRange"
        ).textContent =

            `${formatNumber(minimum)} – ${formatNumber(maximum)} kW`;


        showMessage(

            `Successfully generated ${hours} hourly predictions.`

        );


        // ------------------------------
        // UPDATE MODEL METHOD
        // ------------------------------

        document.getElementById(
            "method"
        ).textContent =
            result.forecast_method;


        // ------------------------------
        // UPDATE CHARTS
        // ------------------------------

        updateForecastCharts(result);


    }

    catch (error) {

        console.error(
            "Forecast Error:",
            error
        );

        showMessage(

            `Forecast Error: ${error.message}`,

            true

        );

    }

    finally {

        button.disabled = false;

        button.innerHTML =
            '<i data-lucide="rocket"></i> Predict';

        if (window.lucide) {

            lucide.createIcons();

        }

    }

}


// ==========================================
// 9. UPDATE FORECAST CHARTS
// ==========================================

function updateForecastCharts(result) {

    const actualDates =
        dashboardData.history_dates;

    const actualValues =
        dashboardData.history_values.map(Number);

    const futureDates =
        result.forecast_dates;

    const predictions =
        result.predictions.map(Number);


    // ------------------------------
    // MAIN CHART
    // ------------------------------

    const allDates = [

        ...actualDates,

        ...futureDates

    ];


    const actualLine = [

        ...actualValues,

        ...predictions.map(() => null)

    ];


    const forecastLine = [

        ...actualValues.map(() => null),

        ...predictions

    ];


    // Connect Last Actual Point
    if (forecastLine.length > 0) {

        forecastLine[actualValues.length - 1] =

            actualValues[actualValues.length - 1];

    }


    mainChart.data.labels = allDates;

    mainChart.data.datasets[0].data = actualLine;

    mainChart.data.datasets[1].data = forecastLine;

    mainChart.update();


    // ------------------------------
    // MINI FORECAST CHART
    // ------------------------------

    const recentCount = Math.min(

        48,

        actualDates.length

    );


    const recentDates = actualDates.slice(
        -recentCount
    );

    const recentValues = actualValues.slice(
        -recentCount
    );


    const miniDates = [

        ...recentDates,

        ...futureDates

    ];


    const miniActual = [

        ...recentValues,

        ...predictions.map(() => null)

    ];


    const miniForecast = [

        ...recentValues.map(() => null),

        ...predictions

    ];


    // Connect Last Actual Point
    if (miniForecast.length > 0) {

        miniForecast[recentValues.length - 1] =

            recentValues[recentValues.length - 1];

    }


    const ctx = document.getElementById(
        "forecastChart"
    ).getContext("2d");


    if (forecastChart) {

        forecastChart.destroy();

    }


    forecastChart = new Chart(ctx, {

        type: "line",

        data: {

            labels: miniDates,

            datasets: [

                {

                    label: "Actual",

                    data: miniActual,

                    borderColor: "#ffcc00",

                    backgroundColor: "transparent",

                    borderWidth: 2.5,

                    pointRadius: 0,

                    tension: 0.3

                },

                {

                    label: "Forecast",

                    data: miniForecast,

                    borderColor: "#0796ff",

                    backgroundColor: "rgba(0,145,255,0.22)",

                    borderWidth: 2.5,

                    pointRadius: 0,

                    tension: 0.3,

                    fill: true

                }

            ]

        },

        options: {

            responsive: true,

            maintainAspectRatio: false,

            interaction: {

                intersect: false,

                mode: "index"

            },

            plugins: {

                legend: {

                    display: false

                }

            },

            scales: {

                x: {

                    ticks: {

                        maxTicksLimit: 8,

                        maxRotation: 0

                    },

                    grid: {

                        color: "rgba(140,160,190,0.12)"

                    }

                },

                y: {

                    beginAtZero: true,

                    grid: {

                        color: "rgba(140,160,190,0.12)"

                    }

                }

            }

        }

    });

}


// ==========================================
// 10. THEME TOGGLE
// ==========================================

const themeButton = document.getElementById(
    "themeToggle"
);


themeButton.addEventListener("click", () => {

    document.body.classList.toggle("light");


    const isLight = document.body.classList.contains(
        "light"
    );


    themeButton.innerHTML = isLight

        ? '<i data-lucide="sun"></i>'

        : '<i data-lucide="moon"></i>';


    if (window.lucide) {

        lucide.createIcons();

    }


    // Update Chart Colors
    Chart.defaults.color = isLight

        ? "#526078"

        : "#aab6ca";


    if (mainChart) {

        mainChart.update();

    }

    if (forecastChart) {

        forecastChart.update();

    }

    if (distributionChart) {

        distributionChart.update();

    }

});


// ==========================================
// 11. NAVIGATION ACTIVE STATE
// ==========================================

document.querySelectorAll(
    ".nav-link"
).forEach(link => {

    link.addEventListener("click", function() {

        document.querySelectorAll(
            ".nav-link"
        ).forEach(item => {

            item.classList.remove("active");

        });

        this.classList.add("active");

    });

});


// ==========================================
// 12. EVENT LISTENERS
// ==========================================

document.getElementById(
    "predictBtn"
).addEventListener(
    "click",
    predictElectricity
);


document.getElementById(
    "forecastDays"
).addEventListener("keydown", event => {

    if (event.key === "Enter") {

        predictElectricity();

    }

});


// ==========================================
// 13. INITIALIZE DASHBOARD
// ==========================================

document.addEventListener(
    "DOMContentLoaded",
    () => {

        if (window.lucide) {

            lucide.createIcons();

        }

        loadDashboard();

    }
);
