import React, { useState, useEffect } from 'react';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import { FiBriefcase } from "react-icons/fi";

interface Department {
  id: number;
  name: string;
  parent_id?: number | null;
  level: number;
  department_type: 'main_office' | 'branch_office' | 'admin';
  children?: Department[];
}

interface HierarchicalDepartmentSelectProps {
  value: string;
  onChange: (value: string) => void;
  required?: boolean;
  className?: string;
  placeholder?: string;
  showAdminDepartments?: boolean;
}

export const HierarchicalDepartmentSelect: React.FC<HierarchicalDepartmentSelectProps> = ({
  value,
  onChange,
  required = false,
  className = "",
  placeholder = "Select department",
  showAdminDepartments = false
}) => {
  const [topLevelDepartments, setTopLevelDepartments] = useState<Department[]>([]);
  const [selectedTopLevel, setSelectedTopLevel] = useState<string>("");
  const [subDepartments, setSubDepartments] = useState<Department[]>([]);
  const [allDepartments, setAllDepartments] = useState<Department[]>([]);
  const [isLoading, setIsLoading] = useState(false);

  useEffect(() => {
    loadDepartments();
  }, []);

  const loadDepartments = async () => {
    setIsLoading(true);
    try {
      const token = localStorage.getItem('token');

      // Try admin endpoint first for full access (including admin departments)
      let response = await fetch('/api/admin/departments/hierarchical', {
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json'
        }
      });

      // If admin endpoint fails, fall back to public auth endpoint for basic departments
      if (!response.ok && response.status === 403) {
        response = await fetch('/api/auth/departments');
      }

      if (response.ok) {
        const data = await response.json();

        const topLevel = [];

        // Handle admin hierarchical response format
        if (data.main_office || data.branch_office || data.admin) {
          // Add main office and branch office
          if (data.main_office && data.main_office.length > 0) {
            topLevel.push(...data.main_office);
          }
          if (data.branch_office && data.branch_office.length > 0) {
            topLevel.push(...data.branch_office);
          }

          // Add admin department if allowed
          if (showAdminDepartments && data.admin && data.admin.length > 0) {
            topLevel.push(...data.admin);
          }
        }
        // Handle public auth departments response format
        else if (data.departments) {
          if (data.departments.main_office && data.departments.main_office.length > 0) {
            topLevel.push(...data.departments.main_office);
          }
          if (data.departments.branch_office && data.departments.branch_office.length > 0) {
            topLevel.push(...data.departments.branch_office);
          }
        }
        
        setTopLevelDepartments(topLevel);
        
        // Flatten all departments for lookup
        const flatDepts = [...topLevel];
        topLevel.forEach(dept => {
          if (dept.children) {
            flatDepts.push(...flattenDepartments(dept.children));
          }
        });
        setAllDepartments(flatDepts);
        
        // If there's a value, determine which top-level department it belongs to
        if (value) {
          const selectedDept = flatDepts.find(d => d.id.toString() === value);
          if (selectedDept) {
            const topLevelDept = findTopLevelParent(selectedDept, topLevel);
            if (topLevelDept) {
              setSelectedTopLevel(topLevelDept.id.toString());
              updateSubDepartments(topLevelDept);
            }
          }
        }
      }
    } catch (error) {
      console.error('Failed to load departments:', error);
    } finally {
      setIsLoading(false);
    }
  };

  const flattenDepartments = (departments: Department[]): Department[] => {
    const result: Department[] = [];
    departments.forEach(dept => {
      result.push(dept);
      if (dept.children && dept.children.length > 0) {
        result.push(...flattenDepartments(dept.children));
      }
    });
    return result;
  };

  const findTopLevelParent = (dept: Department, topLevels: Department[]): Department | null => {
    // If the department is top-level
    if (topLevels.find(tl => tl.id === dept.id)) {
      return dept;
    }
    
    // Find which top-level department this department belongs to
    for (const topLevel of topLevels) {
      const allSubs = flattenDepartments(topLevel.children || []);
      if (allSubs.find(sub => sub.id === dept.id)) {
        return topLevel;
      }
    }
    
    return null;
  };

  const updateSubDepartments = (topLevelDept: Department) => {
    if (topLevelDept.children && topLevelDept.children.length > 0) {
      const allSubs = flattenDepartments(topLevelDept.children);
      setSubDepartments([topLevelDept, ...allSubs]);
    } else {
      setSubDepartments([topLevelDept]);
    }
  };

  const handleTopLevelChange = (topLevelId: string) => {
    setSelectedTopLevel(topLevelId);
    const selectedDept = topLevelDepartments.find(d => d.id.toString() === topLevelId);
    if (selectedDept) {
      updateSubDepartments(selectedDept);
      // Reset the final selection
      onChange("");
    }
  };

  const getDepartmentDisplayName = (dept: Department) => {
    const indent = "  ".repeat(Math.max(0, dept.level - 1));
    return `${indent}${dept.name}`;
  };

  return (
    <div className="space-y-4">
      {/* Top-level department selection */}
      <div className="space-y-2">
        <Label htmlFor="top-level-department">Office Type</Label>
        <div className="relative">
          <FiBriefcase className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-muted-foreground z-10" />
          <Select
            value={selectedTopLevel}
            onValueChange={handleTopLevelChange}
            disabled={isLoading}
          >
            <SelectTrigger className={`pl-10 ${className}`}>
              <SelectValue placeholder="Select office type" />
            </SelectTrigger>
            <SelectContent>
              {topLevelDepartments.map((dept) => (
                <SelectItem key={dept.id} value={dept.id.toString()}>
                  {dept.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      {/* Sub-department selection */}
      {selectedTopLevel && (
        <div className="space-y-2">
          <Label htmlFor="department">Department</Label>
          <div className="relative">
            <FiBriefcase className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-muted-foreground z-10" />
            <Select
              value={value}
              onValueChange={onChange}
              required={required}
              disabled={isLoading}
            >
              <SelectTrigger className={`pl-10 ${className}`}>
                <SelectValue placeholder={placeholder} />
              </SelectTrigger>
              <SelectContent>
                {subDepartments.map((dept) => (
                  <SelectItem key={dept.id} value={dept.id.toString()}>
                    {getDepartmentDisplayName(dept)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
      )}
    </div>
  );
};
