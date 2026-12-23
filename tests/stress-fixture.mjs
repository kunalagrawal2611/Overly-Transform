import {encode} from '../docs/zip.mjs';

const tex=String.raw;
// All numbers, affiliations and references are fictional. Keep the fixture
// deterministic so conversions can be compared across template versions.
export function stressManuscript(count=24){
 const files=new Map();
 const write=(name,value)=>files.set(name,encode(value));
 const rows=Array.from({length:count},(_,i)=>i+1);
 write('paper.tex',tex`\documentclass{article}
\usepackage{amsmath,amssymb,graphicx,booktabs,multirow}
\usepackage{cleveref}
\input{config/macros}
\title{Reliability of Synthetic Sensor Networks}
\author{Ada Example\thanks{Fictional Lab, ada@example.org} \and Ben Sample\thanks{Model Institute, ben@example.org}}
\begin{document}
\maketitle
\begin{abstract}This synthetic experiment tests manuscript conversion under repeated measurements and nested dependencies.\end{abstract}
\section{Protocol}\label{sec:protocol}
Each fictional station uses the same estimator. See \cref{fig:network,tab:network} and Appendix~\ref{sec:details}.
\input{sections/design}
\section{Station measurements}
\input{sections/trials}
\section{Summary}
Station~\ref{trial:1} and station~\ref{trial:${count}} bound the observation period.
\bibliographystyle{plain}
\bibliography{refs/stations,refs/methods}
\appendix
\section{Calibration details}\label{sec:details}
\input{sections/calibration}
\end{document}`);
 write('config/macros.tex',tex`\newcommand{\sensor}[1]{\ensuremath{S_{#1}}}
\DeclareMathOperator{\median}{median}`);
 write('sections/design.tex',tex`\subsection{Data collection}
The calibration rule follows the fictional protocol~\cite{method}.
\begin{figure}[tb]
\centering
\rule{.83\linewidth}{3pt}
\caption{Synthetic sensor network.}\label{fig:network}
\end{figure}
\begin{table}[tb]
\centering
\caption{Grouped measurements by station and channel.}\label{tab:network}
\resizebox{\textwidth}{!}{\begin{tabular}{llrr}
\toprule
Station & Channel & \multicolumn{2}{c}{Measurements}\\
\midrule
\multirow{2}{*}{North} & A & 0.731 & 0.826\\
 & B & 0.619 & 0.934\\
\bottomrule
\end{tabular}}
\end{table}
\input{sections/model}`);
 write('sections/model.tex',tex`\begin{align}
m &= \median(x_1,\ldots,x_n)\label{eq:median}\\
r_i &= x_i-m.\label{eq:residual}
\end{align}
\paragraph{Calibration algorithm}
\begin{enumerate}
\item Sort readings and compute \eqref{eq:median}.
\item Record each residual using \eqref{eq:residual}.
\end{enumerate}`);
 write('sections/trials.tex',rows.map(i=>tex`\input{trials/station-${i}}`).join('\n'));
 for(const i of rows)write('trials/station-'+i+'.tex',tex`\subsection{Station ${i}}\label{trial:${i}}
We represent station ${i} by \sensor{${i}} and compare its observations to the baseline in Section~\ref{sec:protocol}. The synthetic series contains ${100+i} observations, with a separate calibration interval~\cite{log${i}}. The residual follows \eqref{eq:residual}.
\begin{equation}\label{eq:station-${i}}
d_{${i}}=\frac{1}{${100+i}}\sum_{j=1}^{${100+i}} |r_j|.
\end{equation}
We keep the original units in Equation~\eqref{eq:station-${i}} and report absolute deviations.`);
 write('sections/calibration.tex',tex`The final series terminates at station \ref{trial:${count}}. The following literal examples are inert.
\begin{verbatim}
\input{unused} \ref{example} \cite{sample}
\end{verbatim}
End of calibration record.`);
 write('refs/stations.bib',rows.map(i=>'@article{log'+i+',author={Fiction, L.},title={Station record '+i+'},journal={Synthetic Logs},year={2025},volume={3},number={'+i+'},pages={1--4}}').join('\n'));
 write('refs/methods.bib','@article{method,author={Model, T.},title={Calibration protocol},journal={Test Methods},year={2024},volume={1},number={1},pages={1--3},doi={10.0000/sensor_demo}}');
 write('unused.tex','Unused content must stay out of the archive.');
 return files;
}

export function articleTemplate(twoColumns=false){
 return new Map([['sample.tex',encode(tex`\documentclass${twoColumns?'[twocolumn]':''}{article}
\usepackage{amsmath,graphicx,hyperref}
\title{Sample}\author{Template author}
\begin{document}
\maketitle
\begin{abstract}Example\end{abstract}
\section{Example}
\bibliographystyle{plain}
\end{document}`)]]);
}
