def plot_interactive_optimization_results(
    results_df, gdf, gdf_channels, initial_sdyd=200, initial_sddc=200):
    """
    Create an interactive plot showing optimization results with map and 3D surface.
    Uses pre-computed results from results_df.
    
    Parameters:
    - results_df: DataFrame with pre-computed optimization results containing columns:
                 ['sddc_threshold', 'sdyd_threshold', 'total_cost', 'selected_hillslopes', 
                  'treatment_hillslopes', 'untreatable_sdyd', 'final_Sddc']
    - gdf: GeoDataFrame for hillslope mapping with 'WeppID' column
    - gdf_channels: GeoDataFrame for channel mapping
    - initial_sdyd, initial_sddc: initial threshold values for sliders
    
    Returns:
    - ui: widget UI elements
    - out: interactive output widget
    """
    import pandas as pd
    import numpy as np
    import matplotlib.pyplot as plt
    from mpl_toolkits.mplot3d import Axes3D
    import ipywidgets as widgets
    from IPython.display import display
    import matplotlib.patches as mpatches
    from matplotlib.lines import Line2D
    
    # Get unique threshold values from results_df
    sdyd_values = sorted(results_df['sdyd_threshold'].unique())
    sddc_values = sorted(results_df['sddc_threshold'].unique())
    
    # Build cost grid from results_df
    cost_grid = np.full((len(sdyd_values), len(sddc_values)), np.nan)
    for _, row in results_df.iterrows():
        try:
            i = sdyd_values.index(row['sdyd_threshold'])
            j = sddc_values.index(row['sddc_threshold'])
            cost_grid[i, j] = row['total_cost']
        except (ValueError, KeyError):
            continue
    
    # Create sliders
    sdyd_slider = widgets.SelectionSlider(
        options=sdyd_values,
        value=initial_sdyd if initial_sdyd in sdyd_values else sdyd_values[0],
        description='Sdyd Threshold',
        continuous_update=False,
        layout=widgets.Layout(width='600px')
    )
    
    sddc_slider = widgets.SelectionSlider(
        options=sddc_values,
        value=initial_sddc if initial_sddc in sddc_values else sddc_values[0],
        description='Sddc Threshold',
        continuous_update=False,
        layout=widgets.Layout(width='600px')
    )
    
    def plot_all(sdyd_thr, sddc_thr):
        # Find the results for current threshold combination
        current_result = results_df[
            (results_df['sdyd_threshold'] == sdyd_thr) & 
            (results_df['sddc_threshold'] == sddc_thr)
        ]
        
        if current_result.empty:
            print(f"No results found for Sdyd={sdyd_thr}, Sddc={sddc_thr}")
            return
          # Extract data from results
        row = current_result.iloc[0]
        selected_hillslopes = row['selected_hillslopes']
        treatment_hillslopes_raw = row['treatment_hillslopes'] 
        untreatable_sdyd = row['untreatable_sdyd']
        total_cost = row['total_cost']
        final_Sddc = row['final_Sddc']
        
        # Parse treatment_hillslopes if it's stored as string
        import ast
        if isinstance(treatment_hillslopes_raw, str):
            try:
                treatment_hillslopes = ast.literal_eval(treatment_hillslopes_raw)
            except (ValueError, SyntaxError):
                # If parsing fails, assume it's already in correct format
                treatment_hillslopes = treatment_hillslopes_raw
        else:
            treatment_hillslopes = treatment_hillslopes_raw
        
        # Parse selected_hillslopes if it's stored as string
        if isinstance(selected_hillslopes, str):
            try:
                selected_hillslopes = ast.literal_eval(selected_hillslopes)
            except (ValueError, SyntaxError):
                selected_hillslopes = []
        
        # Ensure treatment_hillslopes is a list of lists
        if not isinstance(treatment_hillslopes, list):
            treatment_hillslopes = []
        
        # Build treatment selections for mapping
        treat_select_1_1 = gdf[gdf['WeppID'].isin(treatment_hillslopes[0])] if len(treatment_hillslopes) > 0 and isinstance(treatment_hillslopes[0], list) and len(treatment_hillslopes[0]) > 0 else gdf.iloc[0:0]
        treat_select_1_2 = gdf[gdf['WeppID'].isin(treatment_hillslopes[1])] if len(treatment_hillslopes) > 1 and isinstance(treatment_hillslopes[1], list) and len(treatment_hillslopes[1]) > 0 else gdf.iloc[0:0]
        treat_select_1_3 = gdf[gdf['WeppID'].isin(treatment_hillslopes[2])] if len(treatment_hillslopes) > 2 and isinstance(treatment_hillslopes[2], list) and len(treatment_hillslopes[2]) > 0 else gdf.iloc[0:0]
        
        # Handle untreatable hillslopes
        if hasattr(untreatable_sdyd, 'empty') and not untreatable_sdyd.empty:
            untreatable_ids = untreatable_sdyd['wepp_id'].tolist() if 'wepp_id' in untreatable_sdyd.columns else []
        elif isinstance(untreatable_sdyd, list):
            untreatable_ids = untreatable_sdyd
        else:
            untreatable_ids = []
        
        untreatable_select = gdf[gdf['WeppID'].isin(untreatable_ids)] if untreatable_ids else gdf.iloc[0:0]
        untreated_select = gdf[~gdf['WeppID'].isin(selected_hillslopes)]        
        # Create figure
        fig = plt.figure(figsize=(22, 7))
        
        # Map subplot
        ax_map = fig.add_subplot(1, 2, 1)
        gdf.plot(ax=ax_map, color='white', edgecolor='black', linewidth=0.5)
        if gdf_channels is not None:
            gdf_channels.plot(ax=ax_map, color="#50a5d6", linewidth=1)
        
        # Plot treatment selections
        untreated_select.plot(ax=ax_map, facecolor='lightgrey', edgecolor='black', linewidth=1)
        if not treat_select_1_1.empty:
            treat_select_1_1.plot(ax=ax_map, facecolor='#b2df8a', edgecolor='black', linewidth=1)
        if not treat_select_1_2.empty:
            treat_select_1_2.plot(ax=ax_map, facecolor='#33a02c', edgecolor='black', linewidth=1)
        if not treat_select_1_3.empty:
            treat_select_1_3.plot(ax=ax_map, facecolor='#006400', edgecolor='black', linewidth=1)
        if not untreatable_select.empty:
            untreatable_select.plot(ax=ax_map, facecolor='none', edgecolor='red', linewidth=2, alpha=0.8, zorder=10)
        
        # Legend
        legend_patches = [
            mpatches.Patch(facecolor='lightgrey', edgecolor='black', label='Untreated'),
            mpatches.Patch(facecolor='#b2df8a', edgecolor='black', label='0.5 tons/acre'),
            mpatches.Patch(facecolor='#33a02c', edgecolor='black', label='1 tons/acre'),
            mpatches.Patch(facecolor='#006400', edgecolor='black', label='2 tons/acre'),
            mpatches.Patch(facecolor='none', edgecolor='red', linewidth=2, label='Sdyd Threshold Not Met', alpha=0.8)
        ]
        legend_patches.append(Line2D([0], [0], color='none', label=f"Total Cost ($): {total_cost:,.0f}"))
        legend_patches.append(Line2D([0], [0], color='none', label=f"Final Sddc (t): {final_Sddc:,.2f}"))
        ax_map.legend(handles=legend_patches, loc='lower right', frameon=True)
        ax_map.set_title(f"Selected Hillslopes (Sddc={sddc_thr}, Sdyd={sdyd_thr})", fontsize=14)
        ax_map.set_xlabel('Longitude')
        ax_map.set_ylabel('Latitude')
        
        # 3D surface subplot
        ax3d = fig.add_subplot(1, 2, 2, projection='3d')
        X, Y = np.meshgrid(sdyd_values, sddc_values, indexing='ij')
        surf = ax3d.plot_surface(X, Y, cost_grid, cmap='viridis', alpha=0.7, edgecolor='none')
          # Add current selection indicator
        i = sdyd_values.index(sdyd_thr)
        j = sddc_values.index(sddc_thr)
        if not np.isnan(cost_grid[i, j]):
            current_cost = cost_grid[i, j]
            ax3d.scatter(sdyd_thr, sddc_thr, current_cost, 
                        color='red', s=100, label='Current Selection', zorder=5)
            
            # Vertical line from base to the point
            ax3d.plot([sdyd_thr, sdyd_thr], [sddc_thr, sddc_thr], 
                     [0, current_cost], 'r--', linewidth=2, alpha=0.8)
            
            # Horizontal dotted lines to show cost level on axes
            # Line to Sdyd axis (back wall)
            ax3d.plot([sdyd_thr, sdyd_thr], [min(sddc_values), sddc_thr], 
                     [current_cost, current_cost], 'r--', linewidth=2, alpha=0.8)
            
            
        
        ax3d.set_xlabel('Sediment Yield Threshold (tons)')
        ax3d.set_ylabel('Sediment Discharge Threshold (tons)') 
        ax3d.set_zlabel('Total Cost ($)')
        ax3d.set_title('Total Cost Surface', fontsize=14)
        ax3d.view_init(elev=35, azim=45)
        ax3d.legend()
        
        plt.tight_layout()
        plt.show()
    
    # Create UI
    ui = widgets.HBox([sdyd_slider, sddc_slider])
    out = widgets.interactive_output(plot_all, {'sdyd_thr': sdyd_slider, 'sddc_thr': sddc_slider})
    
    return ui, out